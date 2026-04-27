import { z } from 'zod'
import { runDecisionEngine } from '../../decision/engine.js'
import { createEscalation } from '../../escalation/service.js'
import type { User } from '@data-gateway/shared'

export const ProxyInputSchema = z.object({
  service: z.string().describe('サービス名 (slack, notion, calendar, customer-db 等)'),
  method: z
    .enum(['GET', 'POST', 'PUT', 'DELETE', 'PATCH'])
    .describe('HTTPメソッド'),
  path: z.string().describe('サービス固有のAPIパス'),
  query: z.record(z.unknown()).optional().describe('クエリパラメータ'),
  body: z.record(z.unknown()).optional().describe('リクエストボディ'),
  task_context: z
    .string()
    .describe('このリクエストが何のタスクで必要かの説明（必須）'),
  location: z
    .string()
    .optional()
    .describe('現在地 (X-Forwarded-Location ヘッダ)'),
})

export type ProxyInput = z.infer<typeof ProxyInputSchema>

export async function handleProxyTool(args: ProxyInput, user: User) {
  const escalationCreator = {
    create: createEscalation,
  }

  const result = await runDecisionEngine(
    {
      userId: user.id,
      userEmail: user.email,
      service: args.service,
      method: args.method,
      path: args.path,
      ...(args.query !== undefined ? { query: args.query } : {}),
      ...(args.body !== undefined ? { body: args.body } : {}),
      taskContext: args.task_context,
      ...(args.location !== undefined ? { location: args.location } : {}),
    },
    escalationCreator,
  )

  switch (result.outcome) {
    case 'allowed':
      return {
        status: 'allowed' as const,
        result: result.serviceResult,
        decision_id: '',
      }
    case 'denied':
      return {
        status: 'denied' as const,
        reason: result.reason,
        matched_policy: result.matchedPolicy ?? '',
        decision_id: '',
      }
    case 'escalated':
      return {
        status: 'escalation_pending' as const,
        escalation_id: result.escalationId ?? '',
        reason: result.reason,
        estimated_wait_seconds: 300,
        poll_after_seconds: 30,
      }
  }
}
