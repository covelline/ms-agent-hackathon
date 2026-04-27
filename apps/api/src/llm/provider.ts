import type { LLMMessage, LLMTool, LLMToolResult, LLMResponse } from '@data-gateway/shared'

export interface LLMProvider {
  complete(params: {
    system: string
    messages: LLMMessage[]
    tools?: LLMTool[]
    toolResults?: LLMToolResult[]
    maxTokens?: number
  }): Promise<LLMResponse>
}
