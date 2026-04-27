import { describe, it, expect } from 'vitest'
import { stage1Structural } from '../src/decision/stage1-structural.js'
import type { DecisionRequest } from '../src/decision/types.js'
import type { ParsedUserPolicy } from '../src/policy/schema.js'

const baseRequest: DecisionRequest = {
  userId: '00000000-0000-0000-0000-000000000002',
  userEmail: 'bob@demo.example.com',
  service: 'slack',
  method: 'GET',
  path: '/conversations.history',
  taskContext: 'チームのメッセージを確認する',
}

const bobPolicy: ParsedUserPolicy = {
  subject: 'bob@demo.example.com',
  services: {
    slack: {
      deny: ['エンジニアリング系チャンネル(#dev-*)は読まない'],
      escalate: ['顧客名を含むメッセージの取得は確認'],
    },
  },
}

describe('stage1Structural', () => {
  it('ポリシーが null の場合は need_more_context を返す', () => {
    const result = stage1Structural(baseRequest, null)
    expect(result.outcome).toBe('need_more_context')
  })

  it('サービスポリシーが存在しない場合は need_more_context を返す', () => {
    const result = stage1Structural({ ...baseRequest, service: 'unknown-service' }, bobPolicy)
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

  it('非公開チャンネルは deny される (carolのポリシー)', () => {
    const carolPolicy: ParsedUserPolicy = {
      subject: 'carol@demo.example.com',
      services: {
        slack: {
          deny: ['全ての非公開チャンネル'],
          escalate: [],
        },
      },
    }
    const result = stage1Structural(
      { ...baseRequest, path: '/conversations.history?channel=private-hr', userEmail: 'carol@demo.example.com' },
      carolPolicy,
    )
    expect(result.outcome).toBe('deny')
  })

  it('通常の GET リクエストは need_more_context を返す', () => {
    const result = stage1Structural(baseRequest, bobPolicy)
    expect(result.outcome).toBe('need_more_context')
  })
})
