import type { ParsedUserPolicy } from '../policy/schema.js'
import type { LLMProvider } from '../llm/provider.js'
import type { DecisionRequest, IntermediateOutcome } from './types.js'
import type { ContextGatherResult } from './stage3-context.js'

const SYSTEM_PROMPT = `あなたはData Gatewayの最終判断エージェントです。
収集した文脈情報とポリシーを総合して、最終判断を以下のJSONで返してください:
{"outcome":"allow","reason":"...","matchedRule":null,"recommendedApprover":null}
{"outcome":"deny","reason":"...","matchedRule":"該当ルール","recommendedApprover":null}
{"outcome":"escalate","reason":"...","matchedRule":"該当ルール","recommendedApprover":"admin または 上長のメールアドレス"}

escalate の場合は recommendedApprover を文脈から判断して設定してください。`

interface Stage4Result {
  outcome: IntermediateOutcome
  reason: string
  matchedRule: string | null
  recommendedApprover: string | null
}

export async function stage4FinalDecision(
  request: DecisionRequest,
  policy: ParsedUserPolicy | null,
  context: ContextGatherResult,
  llm: LLMProvider,
): Promise<Stage4Result> {
  const servicePolicy = policy?.services[request.service]
  const denyRules = servicePolicy?.deny ?? []
  const escalateRules = servicePolicy?.escalate ?? []

  const userMessage = `
ユーザー: ${request.userEmail}
リクエスト: ${request.service} ${request.method} ${request.path}
タスク文脈: ${request.taskContext}
現在地: ${request.location ?? '不明'}

収集した文脈:
- カレンダー: ${JSON.stringify(context.calendarContext)}
- Slack: ${JSON.stringify(context.slackContext)}
- Notion: ${JSON.stringify(context.notionContext)}
- サマリ: ${context.summary}

ポリシー(deny): ${JSON.stringify(denyRules)}
ポリシー(escalate): ${JSON.stringify(escalateRules)}
期待されるコンテキスト: ${JSON.stringify(policy?.expected_context ?? {})}
`.trim()

  const response = await llm.complete({
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: userMessage }],
    maxTokens: 512,
  })

  const text = response.content ?? ''
  const jsonMatch = text.match(/\{[\s\S]*\}/)
  if (!jsonMatch) {
    return {
      outcome: 'escalate',
      reason: 'Final judgment parsing failed',
      matchedRule: null,
      recommendedApprover: 'admin',
    }
  }

  try {
    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>
    return {
      outcome: (parsed['outcome'] as IntermediateOutcome | undefined) ?? 'escalate',
      reason: (parsed['reason'] as string | undefined) ?? '',
      matchedRule: (parsed['matchedRule'] as string | null | undefined) ?? null,
      recommendedApprover: (parsed['recommendedApprover'] as string | null | undefined) ?? null,
    }
  } catch {
    return {
      outcome: 'escalate',
      reason: 'Final judgment JSON parse failed',
      matchedRule: null,
      recommendedApprover: 'admin',
    }
  }
}
