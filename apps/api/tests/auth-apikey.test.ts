import { describe, it, expect } from 'vitest'
import { hashApiKey, generateApiKey } from '../src/auth/apikey.js'

describe('hashApiKey', () => {
  it('SHA-256 ハッシュを返す', () => {
    const hash = hashApiKey('dg_demo_alice_a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('同じキーは同じハッシュになる', () => {
    const key = 'dg_demo_test_key'
    expect(hashApiKey(key)).toBe(hashApiKey(key))
  })

  it('異なるキーは異なるハッシュになる', () => {
    expect(hashApiKey('key-a')).not.toBe(hashApiKey('key-b'))
  })
})

describe('generateApiKey', () => {
  it('指定したプレフィックスで始まる', () => {
    const key = generateApiKey('dg_demo_alice')
    expect(key.startsWith('dg_demo_alice_')).toBe(true)
  })

  it('毎回異なるキーを生成する', () => {
    const key1 = generateApiKey('dg_test')
    const key2 = generateApiKey('dg_test')
    expect(key1).not.toBe(key2)
  })

  it('十分な長さがある', () => {
    const key = generateApiKey('dg_test')
    expect(key.length).toBeGreaterThan(20)
  })
})
