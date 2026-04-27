import type { ParsedUserPolicy } from '../policy/schema.js'
import type { LLMProvider } from '../llm/provider.js'
import type { DecisionRequest, IntermediateOutcome } from './types.js'

const SYSTEM_PROMPT = `あなたはData Gatewayの判断エージェントです。
ユーザーのリクエストとポリシーを評価し、以下のいずれかのJSONを返してください。
返却形式（必ずJSON only、余分なテキスト不要）:
{"outcome":"allow","reason":"...","matchedRule":null}
{"outcome":"deny","reason":"...","matchedRule":"該当ルール"}
{"outcome":"escalate","reason":"...","matchedRule":"該当ルール"}
{"outcome":"need_more_context","reason":"...","matchedRule":null}

判断基準:
- deny: ポリシーのdenyルールに明確に該当する場合
- escalate: ポリシーのescalateルールに該当する、または状況が不審な場合
- need_more_context: 判断するには文脈情報（カレンダー、Slack等）が必要な場合
- allow: いずれにも該当せず、通常業務の範囲内と判断できる場合`

interface Stage2Result {
  outcome: IntermediateOutcome
  reason: string
  matchedRule: string | null
}

export async function stage2Content(
  request: DecisionRequest,
  policy: ParsedUserPolicy | null,
  llm: LLMProvider,
): Promise<Stage2Result> {
  const servicePolicy = policy?.services[request.service]
  const denyRules = servicePolicy?.deny ?? []
  const escalateRules = servicePolicy?.escalate ?? []
  const expectedContext = policy?.expected_context

  const userMessage = `
ユーザー: ${request.userEmail}
リクエスト: ${request.service} ${request.method} ${request.path}
タスク文脈: ${request.taskContext}
現在地: ${request.location ?? '不明'}
期待される通常コンテキスト: ${JSON.stringify(expectedContext ?? {})}

ポリシー(deny): ${JSON.stringify(denyRules)}
ポリシー(escalate): ${JSON.stringify(escalateRules)}
  `.trim()

  const response = await llm.complete({
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: userMessage }],
    maxTokens: 256,
  })

  const text = response.content ?? ''
  // JSON を抽出
  const jsonMatch = text.match(/\{[\s\S]*\}/)
  if (!jsonMatch) {
    return { outcome: 'escalate', reason: 'LLM response parsing failed', matchedRule: null }
  }

  try {
    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>
    const outcome = (parsed['outcome'] as IntermediateOutcome | undefined) ?? 'escalate'
    const reason = (parsed['reason'] as string | undefined) ?? ''
    const matchedRule = (parsed['matchedRule'] as string | null | undefined) ?? null
    return { outcome, reason, matchedRule }
  } catch {
    return { outcome: 'escalate', reason: 'LLM response JSON parse failed', matchedRule: null }
  }
}
