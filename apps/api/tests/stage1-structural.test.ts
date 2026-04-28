import { describe, it, expect } from 'vitest'
import { stage1Structural } from '../src/decision/stage1-structural.js'
import type { DecisionRequest } from '../src/decision/types.js'
import type { ParsedPolicy } from '../src/policy/schema.js'

const baseRequest: DecisionRequest = {
  userId: '00000000-0000-0000-0000-000000000002',
  userEmail: 'bob@demo.example.com',
  service: 'slack',
  method: 'GET',
  path: '/conversations.history',
  taskContext: 'チームのメッセージを確認する',
}

const bobPolicy: ParsedPolicy = {
  subject: 'bob@demo.example.com',
  displayName: 'Bob (Member)',
  policyText: `# 絶対NG

- エンジニアリング系チャンネル(#dev-*)の閲覧
- 他人のDM

# 要確認(escalate)

- 顧客名を含むメッセージの取得は確認`,
}

describe('stage1Structural', () => {
  it('ポリシーが null の場合は need_more_context を返す', () => {
    const result = stage1Structural(baseRequest, null)
    expect(result.outcome).toBe('need_more_context')
  })

  it('#dev- チャンネルへのアクセスは deny される', () => {
    const result = stage1Structural(
      { ...baseRequest, path: '/conversations.history?channel=#dev-backend' },
      bobPolicy,
    )
    expect(result.outcome).toBe('deny')
    expect(result.matchedRule).toBeTruthy()
  })

  it('通常チャンネルへのアクセスは need_more_context を返す', () => {
    const result = stage1Structural(
      { ...baseRequest, path: '/conversations.history?channel=general' },
      bobPolicy,
    )
    expect(result.outcome).toBe('need_more_context')
  })

  it('#dev- パターンがポリシーに記載されていなければ deny されない', () => {
    const alicePolicy: ParsedPolicy = {
      subject: 'alice@demo.example.com',
      displayName: 'Alice',
      policyText: `# 絶対NG

- 他人のDMを取得しない`,
    }
    const result = stage1Structural(
      { ...baseRequest, path: '/conversations.history?channel=#dev-backend' },
      alicePolicy,
    )
    expect(result.outcome).toBe('need_more_context')
  })

  it('通常の GET リクエストは need_more_context を返す', () => {
    const result = stage1Structural(baseRequest, bobPolicy)
    expect(result.outcome).toBe('need_more_context')
  })
})
