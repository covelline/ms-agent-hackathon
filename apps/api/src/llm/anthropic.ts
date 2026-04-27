import Anthropic from '@anthropic-ai/sdk'
import type {
  Tool,
  ToolResultBlockParam,
  ToolUseBlock,
  ToolsBetaMessageParam,
} from '@anthropic-ai/sdk/resources/beta/tools/messages'
import type { TextBlock } from '@anthropic-ai/sdk/resources/messages'
import type { LLMMessage, LLMTool, LLMToolResult, LLMResponse } from '@data-gateway/shared'
import type { LLMProvider } from './provider.js'

const DEFAULT_MODEL = process.env['ANTHROPIC_MODEL'] ?? 'claude-sonnet-4-6'
const DEFAULT_MAX_TOKENS = 1024

function toLLMResponse(
  content: Array<TextBlock | ToolUseBlock>,
  stopReason: string | null,
): LLMResponse {
  const textBlocks = content.filter((b): b is TextBlock => b.type === 'text')
  const toolUseBlocks = content.filter((b): b is ToolUseBlock => b.type === 'tool_use')

  return {
    content: textBlocks.map((b) => b.text).join('') || null,
    toolUse:
      toolUseBlocks.length > 0
        ? toolUseBlocks.map((b) => ({
            id: b.id,
            name: b.name,
            input: b.input as Record<string, unknown>,
          }))
        : null,
    stopReason: stopReason ?? 'end_turn',
  }
}

function toSDKTools(tools: LLMTool[]): Tool[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: {
      type: 'object' as const,
      ...t.inputSchema,
    },
  }))
}

function toToolResultMessages(toolResults: LLMToolResult[]): ToolsBetaMessageParam {
  const resultBlocks: ToolResultBlockParam[] = toolResults.map((r) => ({
    type: 'tool_result',
    tool_use_id: r.toolUseId,
    content: [{ type: 'text', text: r.content }],
  }))
  return { role: 'user', content: resultBlocks }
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

    const sdkMessages: ToolsBetaMessageParam[] = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }))

    if (toolResults && toolResults.length > 0) {
      sdkMessages.push(toToolResultMessages(toolResults))
    }

    // Use beta tools endpoint when tools are defined.
    // For system prompt caching we pass an array with cache_control via
    // an untyped override — SDK v0.20.9 only accepts string for `system`,
    // but the underlying API supports the array form.
    const systemWithCache = [
      { type: 'text', text: system, cache_control: { type: 'ephemeral' } },
    ] as unknown as string

    const sdkTools = tools && tools.length > 0 ? toSDKTools(tools) : undefined

    const response = await this.client.beta.tools.messages.create({
      model: DEFAULT_MODEL,
      max_tokens: maxTokens,
      system: systemWithCache,
      messages: sdkMessages,
      ...(sdkTools ? { tools: sdkTools } : {}),
    })

    return toLLMResponse(response.content, response.stop_reason)
  }
}
