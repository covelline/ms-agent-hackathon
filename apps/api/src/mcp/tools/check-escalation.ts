import { z } from 'zod'
import { getEscalation } from '../../escalation/service.js'
import { sql } from '../../db/client.js'

export const CheckEscalationInputSchema = z.object({
  escalation_id: z.string().describe('エスカレーションID'),
})

export type CheckEscalationInput = z.infer<typeof CheckEscalationInputSchema>

export async function handleCheckEscalationTool(args: CheckEscalationInput) {
  const esc = await getEscalation(args.escalation_id)

  if (!esc) {
    return {
      status: 'timeout' as const,
      message: 'エスカレーションが見つかりません。',
    }
  }

  // タイムアウトチェック
  if (esc.status === 'pending' && new Date(esc.expiresAt) < new Date()) {
    await sql`
      UPDATE escalations SET status = 'timeout' WHERE id = ${esc.id}
    `
    return {
      status: 'timeout' as const,
      message:
        'ガバナンス担当者からの応答がありません。後ほど再度お試しください。',
    }
  }

  switch (esc.status) {
    case 'pending':
      return {
        status: 'pending' as const,
        poll_after_seconds: 30,
      }
    case 'approved': {
      const resolverRows = esc.resolvedBy
        ? await sql<{ email: string }[]>`SELECT email FROM users WHERE id = ${esc.resolvedBy}`
        : []
      const resolver = resolverRows[0] ?? null
      return {
        status: 'approved' as const,
        result: { message: '承認されました。元のリクエストを再実行してください。' },
        approved_by: resolver?.email ?? 'admin',
        decision_id: esc.decisionId,
      }
    }
    case 'rejected': {
      const resolverRows = esc.resolvedBy
        ? await sql<{ email: string }[]>`SELECT email FROM users WHERE id = ${esc.resolvedBy}`
        : []
      const resolver = resolverRows[0] ?? null
      return {
        status: 'rejected' as const,
        reason: esc.rejectionReason ?? 'リクエストが拒否されました。',
        rejected_by: resolver?.email ?? 'admin',
        decision_id: esc.decisionId,
      }
    }
    case 'timeout':
      return {
        status: 'timeout' as const,
        message:
          'ガバナンス担当者からの応答がありません。後ほど再度お試しください。',
      }
  }
}
