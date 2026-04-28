import Anthropic from '@anthropic-ai/sdk'
import type {
  Tool,
  ToolResultBlockParam,
  ToolUseBlock,
  ToolUseBlockParam,
  ToolsBetaMessageParam,
} from '@anthropic-ai/sdk/resources/beta/tools/messages'
import type { TextBlockParam } from '@anthropic-ai/sdk/resources/messages'
import type { LLMContentBlock, LLMMessage, LLMTool, LLMToolResult, LLMResponse } from '@data-gateway/shared'
import type { LLMProvider } from './provider.js'

const DEFAULT_MODEL = process.env['ANTHROPIC_MODEL'] ?? 'claude-sonnet-4-6'
const DEFAULT_MAX_TOKENS = 1024

function toSDKMessages(messages: LLMMessage[], toolResults?: LLMToolResult[]): ToolsBetaMessageParam[] {
  const sdkMessages: ToolsBetaMessageParam[] = messages.map((m) => {
    if (typeof m.content === 'string') {
      return { role: m.role, content: m.content }
    }
    const blocks = m.content.map((b): TextBlockParam | ToolUseBlockParam | ToolResultBlockParam => {
      if (b.type === 'text') return { type: 'text', text: b.text }
      if (b.type === 'tool_use') return { type: 'tool_use', id: b.id, name: b.name, input: b.input }
      return {
        type: 'tool_result',
        tool_use_id: b.tool_use_id,
        content: [{ type: 'text', text: b.content }],
      }
    })
    return { role: m.role, content: blocks }
  })

  if (toolResults && toolResults.length > 0) {
    sdkMessages.push({
      role: 'user',
      content: toolResults.map((r): ToolResultBlockParam => ({
        type: 'tool_result',
        tool_use_id: r.toolUseId,
        content: [{ type: 'text', text: r.content }],
      })),
    })
  }

  return sdkMessages
}

function toSDKTools(tools: LLMTool[]): Tool[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: { type: 'object' as const, ...t.inputSchema },
  }))
}

function toRawBlocks(content: Array<{ type: string } & Record<string, unknown>>): LLMContentBlock[] {
  return content.map((b): LLMContentBlock => {
    if (b['type'] === 'text') return { type: 'text', text: b['text'] as string }
    const tu = b as unknown as ToolUseBlock
    return { type: 'tool_use', id: tu.id, name: tu.name, input: tu.input as Record<string, unknown> }
  })
}

export class AnthropicProvider implements LLMProvider {
  private readonly client: Anthropic

  constructor() {
    this.client = new Anthropic()
  }

  async complete(params: {
    system: string
    messages: LLMMessage[]
    tools?: LLMTool[]
    toolResults?: LLMToolResult[]
    maxTokens?: number
  }): Promise<LLMResponse> {
    const { system, messages, tools, toolResults, maxTokens = DEFAULT_MAX_TOKENS } = params

    const sdkMessages = toSDKMessages(messages, toolResults)
    const sdkTools = tools && tools.length > 0 ? toSDKTools(tools) : undefined

    // System prompt caching via untyped override (SDK expects string but API accepts array)
    const systemWithCache = [
      { type: 'text', text: system, cache_control: { type: 'ephemeral' } },
    ] as unknown as string

    const response = await this.client.beta.tools.messages.create({
      model: DEFAULT_MODEL,
      max_tokens: maxTokens,
      system: systemWithCache,
      messages: sdkMessages,
      ...(sdkTools ? { tools: sdkTools } : {}),
    })

    const rawBlocks = toRawBlocks(response.content as unknown as Array<{ type: string } & Record<string, unknown>>)

    const textContent = response.content
      .filter((b) => b.type === 'text')
      .map((b) => (b as { type: 'text'; text: string }).text)
      .join('') || null

    const toolUseBlocks = response.content.filter(
      (b): b is ToolUseBlock => b.type === 'tool_use',
    )

    return {
      content: textContent,
      toolUse: toolUseBlocks.length > 0
        ? toolUseBlocks.map((b) => ({ id: b.id, name: b.name, input: b.input as Record<string, unknown> }))
        : null,
      stopReason: response.stop_reason ?? 'end_turn',
      rawBlocks,
    }
  }
}
