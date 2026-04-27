export interface EscalationItem {
  id: string
  status: string
  recommendedAction: string | null
  recommendedApprover: string | null
  createdAt: string
  expiresAt: string
  decision: {
    id: string
    service: string
    method: string
    path: string
    taskContext: string | null
    userId: string
    userEmail?: string
    reason: string | null
  }
}

export interface DecisionItem {
  id: string
  userId: string
  userEmail?: string
  service: string
  method: string
  path: string
  taskContext: string | null
  decision: string
  reason: string | null
  decisionStage: number
  llmCalls: number
  durationMs: number | null
  createdAt: string
}

export interface DashboardStats {
  pendingEscalations: number
  totalDecisionsToday: number
  allowedToday: number
  deniedToday: number
  escalatedToday: number
}

const API_KEY_STORAGE_KEY = 'dg_api_key'

export function getStoredApiKey(): string {
  return localStorage.getItem(API_KEY_STORAGE_KEY) ?? ''
}

export function setStoredApiKey(key: string): void {
  localStorage.setItem(API_KEY_STORAGE_KEY, key)
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const apiKey = getStoredApiKey()
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      ...(options?.headers ?? {}),
    },
  })
  if (!res.ok) {
    throw new Error(`API error: ${res.status}`)
  }
  return res.json() as Promise<T>
}

export const api = {
  getEscalations: (status?: string) =>
    request<EscalationItem[]>(`/escalations${status ? `?status=${status}` : ''}`),

  resolveEscalation: (id: string, action: 'approve' | 'reject', reason?: string) =>
    request<{ success: boolean }>(`/escalations/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ action, reason }),
    }),

  getDecisions: (limit = 50) =>
    request<DecisionItem[]>(`/decisions?limit=${limit}`),

  getStats: () =>
    request<DashboardStats>('/stats'),
}
