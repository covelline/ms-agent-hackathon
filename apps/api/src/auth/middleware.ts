import type { User } from '@data-gateway/shared'

import { createMiddleware } from 'hono/factory'
import { HTTPException } from 'hono/http-exception'

import { sql } from '../db/client.js'
import { hashApiKey } from './apikey.js'

declare module 'hono' {
  interface ContextVariableMap {
    user: User
  }
}

async function lookupUserByApiKey(keyHash: string): Promise<User | null> {
  const rows = await sql<User[]>`
    SELECT u.id, u.email, u.display_name AS "displayName", u.role, u.created_at AS "createdAt"
    FROM api_keys ak
    JOIN users u ON u.id = ak.user_id
    WHERE ak.key_hash = ${keyHash}
      AND ak.revoked_at IS NULL
    LIMIT 1
  `
  return rows[0] ?? null
}

export const authMiddleware = createMiddleware(async (c, next) => {
  const authHeader = c.req.header('Authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    throw new HTTPException(401, {
      message: JSON.stringify({
        type: 'https://data-gateway.example.com/errors/unauthorized',
        title: 'Unauthorized',
        status: 401,
        detail: 'Missing or invalid Authorization header',
      }),
    })
  }

  const key = authHeader.slice('Bearer '.length)
  const keyHash = hashApiKey(key)
  const user = await lookupUserByApiKey(keyHash)

  if (!user) {
    throw new HTTPException(401, {
      message: JSON.stringify({
        type: 'https://data-gateway.example.com/errors/unauthorized',
        title: 'Unauthorized',
        status: 401,
        detail: 'Invalid API key',
      }),
    })
  }

  // last_used_at を非同期更新 (await しない)
  sql`UPDATE api_keys SET last_used_at = now() WHERE key_hash = ${keyHash}`.catch(() => undefined)

  c.set('user', user)
  await next()
})
