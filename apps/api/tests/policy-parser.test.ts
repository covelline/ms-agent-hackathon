import { describe, it, expect } from 'vitest'
import { parsePolicyMarkdown } from '../src/policy/parser.js'

const VALID_POLICY_MD = `---
subject: alice@example.com
display_name: Alice
---

# 人物像と業務範囲

Aliceはシニアメンバーとして業務に携わっている。

# 絶対NG

- 他人のDMを取得しない

# 要確認(escalate)

- 顧客名を含むメッセージは確認
`

describe('parsePolicyMarkdown', () => {
  it('有効なポリシーMarkdownをパースできる', () => {
    const policy = parsePolicyMarkdown(VALID_POLICY_MD)
    expect(policy.subject).toBe('alice@example.com')
    expect(policy.displayName).toBe('Alice')
  })

  it('policyText にMarkdown本文が含まれる', () => {
    const policy = parsePolicyMarkdown(VALID_POLICY_MD)
    expect(policy.policyText).toContain('人物像と業務範囲')
    expect(policy.policyText).toContain('他人のDMを取得しない')
  })

  it('display_name が省略された場合は null になる', () => {
    const md = `---
subject: bob@example.com
---

# 絶対NG

- 何か
`
    const policy = parsePolicyMarkdown(md)
    expect(policy.subject).toBe('bob@example.com')
    expect(policy.displayName).toBeNull()
  })

  it('subject がない場合は ValidationError をスローする', () => {
    const md = `---
display_name: No Subject
---

# 絶対NG

- 何か
`
    expect(() => parsePolicyMarkdown(md)).toThrow()
  })
})
