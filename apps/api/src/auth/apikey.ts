import { createHash } from 'node:crypto'

export function hashApiKey(key: string): string {
  return createHash('sha256').update(key).digest('hex')
}

export function generateApiKey(prefix: string): string {
  const random = createHash('sha256')
    .update(Math.random().toString() + Date.now().toString())
    .digest('hex')
    .slice(0, 32)
  return `${prefix}_${random}`
}
