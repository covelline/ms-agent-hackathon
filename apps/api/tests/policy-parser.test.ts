import { describe, it, expect } from 'vitest'
import { parsePolicyYaml } from '../src/policy/parser.js'

const VALID_POLICY_YAML = `
version: "1.0"
policies:
  - subject: alice@example.com
    display_name: "Alice"
    services:
      slack:
        deny:
          - 他人のDMを取得しない
        escalate:
          - 顧客名を含むメッセージは確認
defaults:
  decision_base: service_rbac
  decision_when_uncertain: escalate
  context_gathering:
    enabled: true
    sources: [calendar, slack]
    max_steps: 5
    timeout_seconds: 30
  drift_detection: true
  log_all_decisions: true
`

describe('parsePolicyYaml', () => {
  it('有効なポリシーYAMLをパースできる', () => {
    const doc = parsePolicyYaml(VALID_POLICY_YAML)
    expect(doc.version).toBe('1.0')
    expect(doc.policies).toHaveLength(1)
    expect(doc.policies[0]?.subject).toBe('alice@example.com')
  })

  it('deny ルールが正しくパースされる', () => {
    const doc = parsePolicyYaml(VALID_POLICY_YAML)
    const slackPolicy = doc.policies[0]?.services['slack']
    expect(slackPolicy?.deny).toContain('他人のDMを取得しない')
  })

  it('escalate ルールが正しくパースされる', () => {
    const doc = parsePolicyYaml(VALID_POLICY_YAML)
    const slackPolicy = doc.policies[0]?.services['slack']
    expect(slackPolicy?.escalate).toContain('顧客名を含むメッセージは確認')
  })

  it('defaults がパースされる', () => {
    const doc = parsePolicyYaml(VALID_POLICY_YAML)
    expect(doc.defaults?.decision_when_uncertain).toBe('escalate')
    expect(doc.defaults?.context_gathering.enabled).toBe(true)
  })

  it('不正なYAMLで ValidationError をスローする', () => {
    expect(() => parsePolicyYaml('invalid: yaml: : :')).toThrow()
  })

  it('subjectが無効なメールアドレスで ValidationError をスローする', () => {
    const badYaml = `
version: "1.0"
policies:
  - subject: not-an-email
    services: {}
`
    expect(() => parsePolicyYaml(badYaml)).toThrow()
  })

  it('サービスポリシーがない場合でもパースできる', () => {
    const yaml = `
version: "1.0"
policies:
  - subject: bob@example.com
    services: {}
`
    const doc = parsePolicyYaml(yaml)
    expect(doc.policies[0]?.subject).toBe('bob@example.com')
  })

  it('deny が省略された場合はデフォルト空配列になる', () => {
    const yaml = `
version: "1.0"
policies:
  - subject: carol@example.com
    services:
      notion:
        escalate:
          - 何か確認
`
    const doc = parsePolicyYaml(yaml)
    expect(doc.policies[0]?.services['notion']?.deny).toEqual([])
  })
})
