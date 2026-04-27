import { Hono } from 'hono'
import { authMiddleware } from '../auth/middleware.js'
import { sql } from '../db/client.js'

export const decisionsRouter = new Hono()

// GET /decisions?limit=50
decisionsRouter.get('/', authMiddleware, async (c) => {
  const limit = Math.min(Number(c.req.query('limit') ?? '50'), 200)

  const rows = await sql`
    SELECT
      d.id, d.user_id AS "userId", u.email AS "userEmail",
      d.service, d.method, d.path,
      d.task_context AS "taskContext",
      d.decision, d.reason,
      d.decision_stage AS "decisionStage",
      d.llm_calls AS "llmCalls",
      d.duration_ms AS "durationMs",
      d.created_at AS "createdAt"
    FROM decisions d
    JOIN users u ON u.id = d.user_id
    ORDER BY d.created_at DESC
    LIMIT ${limit}
  `
  return c.json(rows)
})

// GET /decisions/stats
decisionsRouter.get('/stats', authMiddleware, async (c) => {
  const [stats] = await sql`
    SELECT
      COUNT(*) FILTER (WHERE created_at >= now() - interval '24 hours') AS "totalDecisionsToday",
      COUNT(*) FILTER (WHERE decision = 'allowed' AND created_at >= now() - interval '24 hours') AS "allowedToday",
      COUNT(*) FILTER (WHERE decision = 'denied' AND created_at >= now() - interval '24 hours') AS "deniedToday",
      COUNT(*) FILTER (WHERE decision = 'escalated' AND created_at >= now() - interval '24 hours') AS "escalatedToday"
    FROM decisions
  `

  const [pending] = await sql`
    SELECT COUNT(*) AS "pendingEscalations"
    FROM escalations
    WHERE status = 'pending'
  `

  return c.json({
    pendingEscalations: Number(pending?.['pendingEscalations'] ?? 0),
    totalDecisionsToday: Number(stats?.['totalDecisionsToday'] ?? 0),
    allowedToday: Number(stats?.['allowedToday'] ?? 0),
    deniedToday: Number(stats?.['deniedToday'] ?? 0),
    escalatedToday: Number(stats?.['escalatedToday'] ?? 0),
  })
})
