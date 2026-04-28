export type UserRole = 'member' | 'admin'

export interface User {
  id: string
  email: string
  displayName: string | null
  role: UserRole
  createdAt: Date
}

export interface ApiKey {
  id: string
  userId: string
  keyHash: string
  keyPrefix: string
  createdAt: Date
  lastUsedAt: Date | null
  revokedAt: Date | null
}

export interface PolicyExpectedContext {
  primaryLocation?: string
  workHours?: string
  typicalDevices?: string[]
}

export interface ServicePolicy {
  credentialRef?: string
  deny: string[]
  escalate: string[]
}

export interface UserPolicy {
  subject: string
  displayName?: string
  expectedContext?: PolicyExpectedContext
  services: Record<string, ServicePolicy>
}

export interface PolicyDefaults {
  decisionBase: string
  decisionWhenUncertain: 'allow' | 'escalate' | 'deny'
  contextGathering: {
    enabled: boolean
    sources: string[]
    maxSteps: number
    timeoutSeconds: number
  }
  driftDetection: boolean
  logAllDecisions: boolean
}

export interface PolicyDocument {
  version: string
  policies: UserPolicy[]
  sharedDefinitions?: Record<string, string[]>
  defaults?: PolicyDefaults
}

export type DecisionOutcome = 'allowed' | 'denied' | 'escalated'
export type DecisionStage = 1 | 2 | 3 | 4

export interface Decision {
  id: string
  userId: string
  service: string
  method: string
  path: string
  taskContext: string | null
  decision: DecisionOutcome
  reason: string | null
  matchedPolicy: string | null
  contextGathered: Record<string, unknown> | null
  decisionStage: DecisionStage
  llmCalls: number
  durationMs: number | null
  serviceResponseStatus: number | null
  createdAt: Date
}

export type EscalationStatus = 'pending' | 'approved' | 'rejected' | 'timeout'

export interface Escalation {
  id: string
  decisionId: string
  status: EscalationStatus
  recommendedAction: string | null
  recommendedApprover: string | null
  resolvedBy: string | null
  resolvedAt: Date | null
  rejectionReason: string | null
  createdAt: Date
  expiresAt: Date
}

export type AlertType = 'drift' | 'anomaly' | 'policy_violation_pattern'
export type AlertSeverity = 'low' | 'medium' | 'high'

export interface AuditAlert {
  id: string
  userId: string | null
  alertType: AlertType
  description: string
  severity: AlertSeverity
  relatedDecisionIds: string[]
  acknowledged: boolean
  acknowledgedBy: string | null
  acknowledgedAt: Date | null
  createdAt: Date
}

export interface ProxyToolInput {
  service: string
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
  path: string
  query?: Record<string, unknown>
  body?: Record<string, unknown>
  task_context: string
}

export type ProxyToolResponse =
  | { status: 'allowed'; result: unknown; decision_id: string }
  | { status: 'denied'; reason: string; matched_policy: string; decision_id: string }
  | { status: 'escalation_pending'; escalation_id: string; reason: string; estimated_wait_seconds: number; poll_after_seconds: number }

export interface CheckEscalationInput {
  escalation_id: string
}

export type CheckEscalationResponse =
  | { status: 'pending'; poll_after_seconds: number }
  | { status: 'approved'; result: unknown; approved_by: string; decision_id: string }
  | { status: 'rejected'; reason: string; rejected_by: string; decision_id: string }
  | { status: 'timeout'; message: string }

export interface ProxyRequest {
  service: string
  method: string
  path: string
  query?: Record<string, unknown>
  body?: Record<string, unknown>
  userId: string
}

export interface ProxyResponse {
  status: number
  data: unknown
}

export type LLMContentBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: string }

export type LLMMessage =
  | { role: 'user'; content: string | LLMContentBlock[] }
  | { role: 'assistant'; content: string | LLMContentBlock[] }

export interface LLMTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

export interface LLMToolResult {
  toolUseId: string
  content: string
}

export interface LLMResponse {
  content: string | null
  toolUse: Array<{ id: string; name: string; input: Record<string, unknown> }> | null
  stopReason: 'end_turn' | 'tool_use' | 'max_tokens' | string
  /** Full content blocks from the assistant turn — use these when appending the assistant message to the conversation history in agentic loops. */
  rawBlocks: LLMContentBlock[]
}
