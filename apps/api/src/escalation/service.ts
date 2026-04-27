import { sql } from '../db/client.js'
import type { Escalation, EscalationStatus } from '@data-gateway/shared'

const ESCALATION_TTL_SECONDS = 60 * 60 * 24 // 24時間

export interface CreateEscalationParams {
  decisionId: string
  recommendedAction: string | null
  recommendedApprover: string | null
}

export interface ResolveEscalationParams {
  escalationId: string
  resolvedBy: string // admin の userId
  action: 'approve' | 'reject'
  rejectionReason?: string
}

export async function createEscalation(
  params: CreateEscalationParams,
): Promise<{ id: string; expiresAt: Date }> {
  const [row] = await sql`
    INSERT INTO escalations (decision_id, status, recommended_action, recommended_approver, expires_at)
    VALUES (
      ${params.decisionId},
      'pending',
      ${params.recommendedAction},
      ${params.recommendedApprover},
      now() + ${`${ESCALATION_TTL_SECONDS} seconds`}::interval
    )
    RETURNING id, expires_at AS "expiresAt"
  `
  return { id: row?.['id'] as string, expiresAt: row?.['expiresAt'] as Date }
}

export async function getEscalation(escalationId: string): Promise<Escalation | null> {
  const rows = await sql<Escalation[]>`
    SELECT
      id, decision_id AS "decisionId", status,
      recommended_action AS "recommendedAction",
      recommended_approver AS "recommendedApprover",
      resolved_by AS "resolvedBy",
      resolved_at AS "resolvedAt",
      rejection_reason AS "rejectionReason",
      created_at AS "createdAt",
      expires_at AS "expiresAt"
    FROM escalations
    WHERE id = ${escalationId}
    LIMIT 1
  `
  return rows[0] ?? null
}

export async function listEscalations(status?: EscalationStatus): Promise<Escalation[]> {
  if (status) {
    return sql<Escalation[]>`
      SELECT
        id, decision_id AS "decisionId", status,
        recommended_action AS "recommendedAction",
        recommended_approver AS "recommendedApprover",
        resolved_by AS "resolvedBy",
        resolved_at AS "resolvedAt",
        rejection_reason AS "rejectionReason",
        created_at AS "createdAt",
        expires_at AS "expiresAt"
      FROM escalations
      WHERE status = ${status}
      ORDER BY created_at DESC
    `
  }
  return sql<Escalation[]>`
    SELECT
      id, decision_id AS "decisionId", status,
      recommended_action AS "recommendedAction",
      recommended_approver AS "recommendedApprover",
      resolved_by AS "resolvedBy",
      resolved_at AS "resolvedAt",
      rejection_reason AS "rejectionReason",
      created_at AS "createdAt",
      expires_at AS "expiresAt"
    FROM escalations
    ORDER BY created_at DESC
    LIMIT 100
  `
}

export async function resolveEscalation(
  params: ResolveEscalationParams,
): Promise<Escalation | null> {
  const newStatus: EscalationStatus = params.action === 'approve' ? 'approved' : 'rejected'

  const rows = await sql<Escalation[]>`
    UPDATE escalations
    SET
      status = ${newStatus},
      resolved_by = ${params.resolvedBy},
      resolved_at = now(),
      rejection_reason = ${params.rejectionReason ?? null}
    WHERE id = ${params.escalationId}
      AND status = 'pending'
    RETURNING
      id, decision_id AS "decisionId", status,
      recommended_action AS "recommendedAction",
      recommended_approver AS "recommendedApprover",
      resolved_by AS "resolvedBy",
      resolved_at AS "resolvedAt",
      rejection_reason AS "rejectionReason",
      created_at AS "createdAt",
      expires_at AS "expiresAt"
  `
  return rows[0] ?? null
}

export async function expireStaleEscalations(): Promise<number> {
  const rows = await sql`
    UPDATE escalations
    SET status = 'timeout'
    WHERE status = 'pending'
      AND expires_at < now()
    RETURNING id
  `
  return rows.length
}
