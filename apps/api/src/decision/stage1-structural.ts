import type { ParsedPolicy } from '../policy/schema.js'
import type { DecisionRequest, IntermediateOutcome } from './types.js'

export function stage1Structural(
  request: DecisionRequest,
  policy: ParsedPolicy | null,
): { outcome: IntermediateOutcome; matchedRule?: string } {
  if (!policy) {
    return { outcome: 'need_more_context' }
  }

  const pathLower = request.path.toLowerCase()
  const policyLower = policy.policyText.toLowerCase()

  // #dev- channel access: explicitly denied in engineering-restricted policies
  if (pathLower.includes('#dev-') && policyLower.includes('#dev-')) {
    return { outcome: 'deny', matchedRule: 'エンジニアリング系チャンネル(#dev-*)の閲覧禁止' }
  }

  return { outcome: 'need_more_context' }
}
