import postgres from 'postgres'

const sslOptions =
  process.env['NODE_ENV'] === 'production'
    ? { rejectUnauthorized: false }
    : false

export const sql = postgres(process.env['DATABASE_URL'] ?? '', {
  ssl: sslOptions,
})
