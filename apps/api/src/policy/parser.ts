import { ValidationError } from '@data-gateway/shared'

import * as yaml from 'js-yaml'

import { sql } from '../db/client.js'
import {
  PolicyDocumentSchema,
  type ParsedPolicyDocument,
  type ParsedUserPolicy,
} from './schema.js'

export function parsePolicyYaml(yamlString: string): ParsedPolicyDocument {
  let raw: unknown
  try {
    raw = yaml.load(yamlString)
  } catch (err) {
    throw new ValidationError(`Invalid YAML: ${String(err)}`)
  }

  const result = PolicyDocumentSchema.safeParse(raw)
  if (!result.success) {
    throw new ValidationError(`Policy validation failed: ${result.error.message}`)
  }
  return result.data
}

export async function getUserPolicy(userId: string): Promise<ParsedUserPolicy | null> {
  const rows = await sql`
    SELECT policy_json
    FROM policies
    WHERE user_id = ${userId}
      AND active = true
    ORDER BY version DESC
    LIMIT 1
  `
  const row = rows[0]
  if (!row) return null

  const doc = PolicyDocumentSchema.safeParse(row['policy_json'])
  if (!doc.success) return null

  // policy_json には policies 配列があるので最初のものを返す
  return doc.data.policies[0] ?? null
}
