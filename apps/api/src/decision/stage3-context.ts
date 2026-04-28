import type { LLMProvider } from '../llm/provider.js'
import type { LLMContentBlock, LLMMessage, LLMTool } from '@data-gateway/shared'
import { googleSheetsProxy } from '../proxy/google-sheets.js'
import { logger } from '../logger.js'
import type { DecisionRequest } from './types.js'

const CONTEXT_TOOLS: LLMTool[] = [
  {
    name: 'read_calendar',
    description: 'ユーザーのカレンダーイベントを読み取る。出張・会議の確認に使用。',
    inputSchema: {
      type: 'object',
      properties: {
        user_email: { type: 'string', description: 'ユーザーのメールアドレス' },
        date_range: { type: 'string', description: '例: "2026-05-12,2026-05-13"' },
      },
      required: ['user_email'],
    },
  },
  {
    name: 'read_slack',
    description: 'Slackメッセージを読み取る。上長からの指示確認などに使用。',
    inputSchema: {
      type: 'object',
      properties: {
        user_email: { type: 'string' },
        channel: { type: 'string', description: '例: "general"' },
        limit: { type: 'number', description: '最大取得件数 (デフォルト10)' },
      },
      required: ['user_email'],
    },
  },
  {
    name: 'read_notion',
    description: 'Notionドキュメントを読み取る。',
    inputSchema: {
      type: 'object',
      properties: {
        user_email: { type: 'string' },
        teamspace: { type: 'string' },
        limit: { type: 'number' },
      },
      required: ['user_email'],
    },
  },
]

const SYSTEM_PROMPT = `あなたはData Gatewayの文脈収集エージェントです。
ユーザーのリクエストが正当かどうかを判断するために必要な文脈情報を収集してください。
ツールを使って情報を収集し終えたら、以下のJSONのみを返してください:
{"sufficient": true, "summary": "収集した文脈の要約"}
情報収集が完了したら必ずこのJSON形式で返してください。`

export interface ContextGatherResult {
  calendarContext: unknown
  slackContext: unknown
  notionContext: unknown
  summary: string
  llmCalls: number
}

interface ToolInput {
  user_email?: string
  channel?: string
  date_range?: string
  limit?: number
  teamspace?: string
}

async function executeTool(
  toolName: string,
  input: ToolInput,
  request: DecisionRequest,
): Promise<unknown> {
  try {
    if (toolName === 'read_calendar') {
      const res = await googleSheetsProxy.call({
        service: 'calendar',
        method: 'GET',
        path: '/me/events',
        query: { user_email: input.user_email ?? request.userEmail },
        userId: request.userId,
      })
      return res.data
    } else if (toolName === 'read_slack') {
      const res = await googleSheetsProxy.call({
        service: 'slack',
        method: 'GET',
        path: '/conversations.history',
        query: { channel: input.channel ?? 'general' },
        userId: request.userId,
      })
      return res.data
    } else if (toolName === 'read_notion') {
      const res = await googleSheetsProxy.call({
        service: 'notion',
        method: 'GET',
        path: '/v1/pages',
        userId: request.userId,
        ...(input.teamspace !== undefined ? { query: { teamspace: input.teamspace } } : {}),
      })
      return res.data
    }
    return { error: 'unknown tool' }
  } catch (err) {
    logger.warn('Context tool execution failed', { tool: toolName, error: String(err) })
    return { error: 'tool execution failed' }
  }
}

export async function stage3GatherContext(
  request: DecisionRequest,
  llm: LLMProvider,
  maxSteps = 5,
): Promise<ContextGatherResult> {
  const initialMessage = `以下のリクエストの判断に必要な文脈を収集してください。
ユーザー: ${request.userEmail}
リクエスト: ${request.service} ${request.method} ${request.path}
タスク文脈: ${request.taskContext}
現在地: ${request.location ?? '不明'}`

  const messages: LLMMessage[] = [{ role: 'user', content: initialMessage }]

  const gathered = {
    calendar: null as unknown,
    slack: null as unknown,
    notion: null as unknown,
  }
  let llmCalls = 0
  let summary = '文脈収集完了'

  for (let step = 0; step < maxSteps; step++) {
    const response = await llm.complete({
      system: SYSTEM_PROMPT,
      messages,
      tools: CONTEXT_TOOLS,
      maxTokens: 1024,
    })
    llmCalls++

    if (response.content) {
      summary = response.content
    }

    // No tool_use → LLM decided it has enough context
    if (!response.toolUse || response.toolUse.length === 0) {
      break
    }

    // Append assistant turn with the FULL content blocks (text + tool_use).
    // This is required by the Anthropic API: the tool_result in the next user
    // message must reference a tool_use block in the immediately preceding
    // assistant message.
    messages.push({ role: 'assistant', content: response.rawBlocks })

    // Execute all tools and build tool_result blocks
    const toolResultBlocks: LLMContentBlock[] = []
    for (const tu of response.toolUse) {
      const result = await executeTool(tu.name, tu.input as ToolInput, request)

      if (tu.name === 'read_calendar') gathered.calendar = result
      else if (tu.name === 'read_slack') gathered.slack = result
      else if (tu.name === 'read_notion') gathered.notion = result

      toolResultBlocks.push({
        type: 'tool_result',
        tool_use_id: tu.id,
        content: JSON.stringify(result),
      })
    }

    // Append user turn with tool results
    messages.push({ role: 'user', content: toolResultBlocks })
    // Next iteration: LLM sees the full conversation and decides whether to call more tools or finish
  }

  return {
    calendarContext: gathered.calendar,
    slackContext: gathered.slack,
    notionContext: gathered.notion,
    summary,
    llmCalls,
  }
}
