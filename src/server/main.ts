import { startServer } from './server.js'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  console.error('Set DATABASE_URL to the PostgreSQL database to use.')
  process.exit(1)
}

const port = Number(process.env.PORT || 3000)

try {
  const server = await startServer({ databaseUrl, port })
  console.log(`Taskboard is running on port ${port}`)

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void server.close())
  }
} catch (error) {
  console.error('Taskboard could not start:', error instanceof Error ? error.message : error)
  process.exit(1)
}
