import matter from 'gray-matter'

import { ValidationError } from '@data-gateway/shared'

import { sql } from '../db/client.js'
import type { ParsedPolicy } from './schema.js'

export function parsePolicyMarkdown(text: string): ParsedPolicy {
  let parsed: ReturnType<typeof matter>
  try {
    parsed = matter(text)
  } catch (err) {
    throw new ValidationError(`Failed to parse policy front matter: ${String(err)}`)
  }

  const subject = parsed.data['subject'] as string | undefined
  if (!subject || typeof subject !== 'string') {
    throw new ValidationError('Policy front matter must include a valid "subject" field')
  }

  return {
    subject,
    displayName: (parsed.data['display_name'] as string | undefined) ?? null,
    policyText: parsed.content.trim(),
  }
}

export async function getUserPolicy(userId: string): Promise<ParsedPolicy | null> {
  const rows = await sql`
    SELECT policy_text, subject, display_name
    FROM policies
    WHERE user_id = ${userId}
      AND active = true
    ORDER BY version DESC
    LIMIT 1
  `
  const row = rows[0]
  if (!row) return null

  return {
    subject: row['subject'] as string,
    displayName: (row['display_name'] as string | null) ?? null,
    policyText: row['policy_text'] as string,
  }
}
