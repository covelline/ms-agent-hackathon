import type { LLMProvider } from '../llm/provider.js'
import type { LLMMessage, LLMTool, LLMToolResult } from '@data-gateway/shared'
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
      const notionReq = {
        service: 'notion',
        method: 'GET',
        path: '/v1/pages',
        userId: request.userId,
        ...(input.teamspace !== undefined ? { query: { teamspace: input.teamspace } } : {}),
      }
      const res = await googleSheetsProxy.call(notionReq)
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
      maxTokens: 512,
    })
    llmCalls++

    // tool_use がなければ終了
    if (!response.toolUse || response.toolUse.length === 0) {
      summary = response.content ?? '文脈収集完了'
      break
    }

    // ツールを実行して結果を収集
    const toolResults: LLMToolResult[] = []
    for (const tu of response.toolUse) {
      const input = tu.input as ToolInput
      const result = await executeTool(tu.name, input, request)

      // 収集データを格納
      if (tu.name === 'read_calendar') {
        gathered.calendar = result
      } else if (tu.name === 'read_slack') {
        gathered.slack = result
      } else if (tu.name === 'read_notion') {
        gathered.notion = result
      }

      toolResults.push({ toolUseId: tu.id, content: JSON.stringify(result) })
    }

    // アシスタントの tool_use メッセージを会話に追加
    // AnthropicProvider は toolResults を別途 user メッセージとして追加するので
    // ここでは assistant の応答内容を messages に追加し、次のループで toolResults を渡す
    messages.push({
      role: 'assistant',
      content: response.content ?? '',
    })

    // tool results を持つ次のターンを実行
    const followUp = await llm.complete({
      system: SYSTEM_PROMPT,
      messages,
      tools: CONTEXT_TOOLS,
      toolResults,
      maxTokens: 256,
    })
    llmCalls++

    summary = followUp.content ?? '文脈収集完了'

    if (!followUp.toolUse || followUp.toolUse.length === 0) {
      break
    }

    // さらにツール呼び出しがある場合は会話を継続
    messages.push({ role: 'user', content: toolResults.map((r) => r.content).join('\n') })
    messages.push({ role: 'assistant', content: followUp.content ?? '' })
  }

  return {
    calendarContext: gathered.calendar,
    slackContext: gathered.slack,
    notionContext: gathered.notion,
    summary,
    llmCalls,
  }
}
