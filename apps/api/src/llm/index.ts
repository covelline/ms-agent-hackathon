export { AnthropicProvider } from './anthropic.js'
export type { LLMProvider } from './provider.js'

import { AnthropicProvider } from './anthropic.js'

export const llmProvider: import('./provider.js').LLMProvider = new AnthropicProvider()
