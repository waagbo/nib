import { buildApp } from './app.js'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  console.error('Set DATABASE_URL to a PostgreSQL database, such as postgres://user:password@localhost:5432/taskboard')
  process.exit(1)
}

const app = await buildApp({ databaseUrl })
await app.listen({ port: Number(process.env.PORT || 3000), host: '0.0.0.0' })
console.log(`Taskboard is listening on port ${process.env.PORT || 3000}`)

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => app.close().then(() => process.exit(0)))
}
