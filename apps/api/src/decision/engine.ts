import { sql } from '../db/client.js'
import { getUserPolicy } from '../policy/parser.js'
import { llmProvider } from '../llm/index.js'
import { googleSheetsProxy } from '../proxy/google-sheets.js'
import { logger } from '../logger.js'
import { stage1Structural } from './stage1-structural.js'
import { stage2Content } from './stage2-content.js'
import { stage3GatherContext } from './stage3-context.js'
import { stage4FinalDecision } from './stage4-final.js'
import type { DecisionRequest, DecisionResult } from './types.js'
import type { DecisionOutcome } from '@data-gateway/shared'

/** escalation サービスのインターフェース（循環依存を避けるためここで定義） */
export interface EscalationCreator {
  create(params: {
    decisionId: string
    recommendedAction: string | null
    recommendedApprover: string | null
  }): Promise<{ id: string; expiresAt: Date }>
}

export async function runDecisionEngine(
  request: DecisionRequest,
  escalationCreator: EscalationCreator,
): Promise<DecisionResult> {
  const startTime = Date.now()
  let llmCalls = 0
  let contextGathered: Record<string, unknown> | null = null

  const policy = await getUserPolicy(request.userId)

  logger.debug('Decision engine started', {
    userId: request.userId,
    service: request.service,
    method: request.method,
    path: request.path,
  })

  // Stage 1: 構造判定
  const s1 = stage1Structural(request, policy)
  if (s1.outcome === 'deny') {
    logger.info('Stage1 deny', { matchedRule: s1.matchedRule })
    return await finalize(request, {
      outcome: 'denied',
      reason: `[Stage1] Structural deny: ${s1.matchedRule ?? ''}`,
      matchedPolicy: s1.matchedRule ?? null,
      stage: 1,
      llmCalls,
      contextGathered: null,
      startTime,
      escalationCreator,
    })
  }

  // Stage 2: 内容判定
  const s2 = await stage2Content(request, policy, llmProvider)
  llmCalls += 1

  if (s2.outcome === 'allow') {
    logger.info('Stage2 allow', { reason: s2.reason })
    return await finalize(request, {
      outcome: 'allowed',
      reason: `[Stage2] ${s2.reason}`,
      matchedPolicy: s2.matchedRule,
      stage: 2,
      llmCalls,
      contextGathered: null,
      startTime,
      escalationCreator,
    })
  }
  if (s2.outcome === 'deny') {
    logger.info('Stage2 deny', { reason: s2.reason, matchedRule: s2.matchedRule })
    return await finalize(request, {
      outcome: 'denied',
      reason: `[Stage2] ${s2.reason}`,
      matchedPolicy: s2.matchedRule,
      stage: 2,
      llmCalls,
      contextGathered: null,
      startTime,
      escalationCreator,
    })
  }
  if (s2.outcome === 'escalate') {
    logger.info('Stage2 escalate', { reason: s2.reason })
    return await finalize(request, {
      outcome: 'escalated',
      reason: `[Stage2] ${s2.reason}`,
      matchedPolicy: s2.matchedRule,
      stage: 2,
      llmCalls,
      contextGathered: null,
      startTime,
      escalationCreator,
      recommendedApprover: 'admin',
    })
  }

  // Stage 3: 文脈収集
  logger.debug('Stage3 context gathering started')
  const s3 = await stage3GatherContext(request, llmProvider)
  llmCalls += s3.llmCalls
  contextGathered = {
    calendar: s3.calendarContext,
    slack: s3.slackContext,
    notion: s3.notionContext,
    summary: s3.summary,
  }

  // Stage 4: 統合判断
  const s4 = await stage4FinalDecision(request, policy, s3, llmProvider)
  llmCalls += 1

  const outcome: DecisionOutcome =
    s4.outcome === 'allow' ? 'allowed' : s4.outcome === 'deny' ? 'denied' : 'escalated'

  logger.info('Stage4 final decision', { outcome, reason: s4.reason })

  return await finalize(request, {
    outcome,
    reason: `[Stage4] ${s4.reason}`,
    matchedPolicy: s4.matchedRule,
    stage: 4,
    llmCalls,
    contextGathered,
    startTime,
    escalationCreator,
    recommendedApprover: s4.recommendedApprover,
    recommendedAction: s4.reason,
  })
}

interface FinalizeParams {
  outcome: DecisionOutcome
  reason: string
  matchedPolicy: string | null
  stage: 1 | 2 | 3 | 4
  llmCalls: number
  contextGathered: Record<string, unknown> | null
  startTime: number
  escalationCreator: EscalationCreator
  recommendedApprover?: string | null
  recommendedAction?: string | null
}

async function finalize(
  request: DecisionRequest,
  params: FinalizeParams,
): Promise<DecisionResult> {
  const durationMs = Date.now() - params.startTime

  // DB に記録
  // postgres の sql.json() は JSONValue を期待するため unknown にキャストする
  const contextJson = params.contextGathered !== null
    ? sql.json(params.contextGathered as unknown as import('postgres').JSONValue)
    : null

  const rows = await sql`
    INSERT INTO decisions (
      user_id, service, method, path, task_context,
      decision, reason, matched_policy, context_gathered,
      decision_stage, llm_calls, duration_ms
    ) VALUES (
      ${request.userId}, ${request.service}, ${request.method}, ${request.path},
      ${request.taskContext},
      ${params.outcome}, ${params.reason}, ${params.matchedPolicy},
      ${contextJson},
      ${params.stage}, ${params.llmCalls}, ${durationMs}
    )
    RETURNING id
  `

  const firstRow = rows[0]
  const decisionId = (firstRow?.['id'] as string | undefined) ?? ''

  // Google Sheets から実際のデータを取得 (allowed の場合)
  let serviceResult: unknown = null
  if (params.outcome === 'allowed') {
    try {
      const proxyReq = {
        service: request.service,
        method: request.method,
        path: request.path,
        userId: request.userId,
        ...(request.query !== undefined ? { query: request.query } : {}),
        ...(request.body !== undefined ? { body: request.body } : {}),
      }
      const proxyRes = await googleSheetsProxy.call(proxyReq)
      serviceResult = proxyRes.data
    } catch (err) {
      logger.warn('Service proxy call failed', { error: String(err) })
      serviceResult = { error: 'service unavailable' }
    }
  }

  // escalate の場合はエスカレーションレコードを作成
  if (params.outcome === 'escalated' && decisionId !== '') {
    const esc = await params.escalationCreator.create({
      decisionId,
      recommendedAction: params.recommendedAction ?? null,
      recommendedApprover: params.recommendedApprover ?? 'admin',
    })
    return {
      outcome: params.outcome,
      reason: params.reason,
      matchedPolicy: params.matchedPolicy,
      stage: params.stage,
      llmCalls: params.llmCalls,
      contextGathered: params.contextGathered,
      escalationId: esc.id,
      serviceResult,
    }
  }

  return {
    outcome: params.outcome,
    reason: params.reason,
    matchedPolicy: params.matchedPolicy,
    stage: params.stage,
    llmCalls: params.llmCalls,
    contextGathered: params.contextGathered,
    serviceResult,
  }
}
