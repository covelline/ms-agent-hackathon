import { Hono } from 'hono'
import { authMiddleware } from '../auth/middleware.js'
import {
  listEscalations,
  getEscalation,
  resolveEscalation,
} from '../escalation/service.js'
import { sql } from '../db/client.js'
import type { EscalationStatus } from '@data-gateway/shared'

const VALID_ESCALATION_STATUSES: EscalationStatus[] = ['pending', 'approved', 'rejected', 'timeout']

export const escalationsRouter = new Hono()

// GET /escalations?status=pending
escalationsRouter.get('/', authMiddleware, async (c) => {
  const rawStatus = c.req.query('status')
  const status =
    rawStatus !== undefined && (VALID_ESCALATION_STATUSES as string[]).includes(rawStatus)
      ? (rawStatus as EscalationStatus)
      : undefined

  const escalations = await listEscalations(status)

  const enriched = await Promise.all(
    escalations.map(async (esc) => {
      const [decision] = await sql`
        SELECT d.id, d.service, d.method, d.path, d.task_context AS "taskContext",
               d.reason, d.user_id AS "userId",
               u.email AS "userEmail"
        FROM decisions d
        JOIN users u ON u.id = d.user_id
        WHERE d.id = ${esc.decisionId}
      `
      return { ...esc, decision: decision ?? null }
    }),
  )

  return c.json(enriched)
})

// GET /escalations/:id
escalationsRouter.get('/:id', authMiddleware, async (c) => {
  const id = c.req.param('id')
  const esc = await getEscalation(id)
  if (!esc) {
    return c.json(
      {
        type: 'https://data-gateway.example.com/errors/not-found',
        title: 'Not Found',
        status: 404,
      },
      404,
    )
  }
  return c.json(esc)
})

// POST /escalations/:id/resolve
escalationsRouter.post('/:id/resolve', authMiddleware, async (c) => {
  const user = c.get('user')
  if (user.role !== 'admin') {
    return c.json(
      {
        type: 'https://data-gateway.example.com/errors/forbidden',
        title: 'Forbidden',
        status: 403,
      },
      403,
    )
  }

  const id = c.req.param('id')

  let body: unknown
  try {
    body = await c.req.json()
  } catch {
    return c.json(
      {
        type: 'https://data-gateway.example.com/errors/bad-request',
        title: 'Bad Request',
        status: 400,
      },
      400,
    )
  }

  if (
    typeof body !== 'object' ||
    body === null ||
    !('action' in body) ||
    (body.action !== 'approve' && body.action !== 'reject')
  ) {
    return c.json(
      {
        type: 'https://data-gateway.example.com/errors/bad-request',
        title: 'Bad Request',
        status: 400,
        detail: 'action must be "approve" or "reject"',
      },
      400,
    )
  }

  const typedBody = body as { action: 'approve' | 'reject'; reason?: unknown }
  const rejectionReason =
    typeof typedBody.reason === 'string' ? typedBody.reason : undefined

  const updated = await resolveEscalation(
    rejectionReason !== undefined
      ? {
          escalationId: id,
          resolvedBy: user.id,
          action: typedBody.action,
          rejectionReason,
        }
      : {
          escalationId: id,
          resolvedBy: user.id,
          action: typedBody.action,
        },
  )

  if (!updated) {
    return c.json(
      {
        type: 'https://data-gateway.example.com/errors/conflict',
        title: 'Conflict',
        status: 409,
        detail: 'Escalation not found or already resolved',
      },
      409,
    )
  }

  return c.json({ success: true, escalation: updated })
})
