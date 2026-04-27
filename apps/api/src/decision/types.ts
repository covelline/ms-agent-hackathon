import type { DecisionOutcome, DecisionStage } from '@data-gateway/shared'

export interface DecisionRequest {
  userId: string
  userEmail: string
  service: string
  method: string
  path: string
  query?: Record<string, unknown>
  body?: Record<string, unknown>
  taskContext: string
  location?: string // X-Forwarded-Location ヘッダの値
}

export interface DecisionResult {
  outcome: DecisionOutcome
  reason: string
  matchedPolicy: string | null
  stage: DecisionStage
  llmCalls: number
  contextGathered: Record<string, unknown> | null
  /** escalate の場合のみ存在 */
  escalationId?: string
  /** allowed の場合のみ: サービスへのプロキシ結果 */
  serviceResult?: unknown
}

export type IntermediateOutcome = 'allow' | 'deny' | 'escalate' | 'need_more_context'
