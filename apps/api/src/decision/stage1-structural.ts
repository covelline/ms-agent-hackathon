import type { ParsedUserPolicy } from '../policy/schema.js'
import type { DecisionRequest, IntermediateOutcome } from './types.js'

export function stage1Structural(
  request: DecisionRequest,
  policy: ParsedUserPolicy | null,
): { outcome: IntermediateOutcome; matchedRule?: string } {
  if (!policy) {
    return { outcome: 'need_more_context' }
  }

  const servicePolicy = policy.services[request.service]
  if (!servicePolicy) {
    return { outcome: 'need_more_context' }
  }

  // シンプルな文字列包含チェック
  const pathLower = request.path.toLowerCase()
  for (const rule of servicePolicy.deny) {
    const ruleLower = rule.toLowerCase()
    // ワイルドカードパターン: #dev-* など
    if (ruleLower.includes('#dev-') && pathLower.includes('#dev-')) {
      return { outcome: 'deny', matchedRule: rule }
    }
    // private チャンネル
    if (
      ruleLower.includes('非公開') &&
      (pathLower.includes('private') || pathLower.includes('非公開'))
    ) {
      return { outcome: 'deny', matchedRule: rule }
    }
  }

  return { outcome: 'need_more_context' }
}
