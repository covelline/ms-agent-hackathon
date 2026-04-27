import { readdir, readFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sql } from './client.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const migrationsDir = join(__dirname, 'migrations')

export async function runMigrations(): Promise<void> {
  // まず migrations テーブルだけ作る (まだ存在しない可能性があるため)
  await sql`
    CREATE TABLE IF NOT EXISTS migrations (
      id SERIAL PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `

  const files = (await readdir(migrationsDir))
    .filter((f) => f.endsWith('.sql'))
    .sort()

  for (const file of files) {
    const [existing] = await sql`SELECT id FROM migrations WHERE name = ${file}`
    if (existing) continue

    const content = await readFile(join(migrationsDir, file), 'utf-8')
    await sql.unsafe(content)
    await sql`INSERT INTO migrations (name) VALUES (${file})`
    // logger は未実装のため process.stdout を使う（後で logger に差し替え可）
    process.stdout.write(`Migration applied: ${file}\n`)
  }
}

// CLI として直接実行された場合
const isMain = process.argv[1] === fileURLToPath(import.meta.url)
if (isMain) {
  runMigrations()
    .then(() => {
      process.stdout.write('All migrations applied.\n')
      process.exit(0)
    })
    .catch((err: unknown) => {
      process.stderr.write(`Migration failed: ${String(err)}\n`)
      process.exit(1)
    })
}
