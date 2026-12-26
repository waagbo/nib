import { randomBytes } from 'node:crypto'
import pg from 'pg'

/**
 * An empty, private place in the real PostgreSQL: a new schema, and a
 * connection URL that makes it the only one the app sees.
 */
export async function createTestDatabase(name = `test_${randomBytes(6).toString('hex')}`) {
  const base = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL
  if (!base) throw new Error('Set DATABASE_URL (or TEST_DATABASE_URL) to run the tests')

  const run = async (sql: string) => {
    const client = new pg.Client({ connectionString: base })
    await client.connect()
    try {
      await client.query(sql)
    } finally {
      await client.end()
    }
  }
  await run(`DROP SCHEMA IF EXISTS ${name} CASCADE; CREATE SCHEMA ${name}`)

  const url = new URL(base)
  url.searchParams.set('options', `-c search_path=${name}`)

  return {
    url: url.toString(),
    drop: () => run(`DROP SCHEMA IF EXISTS ${name} CASCADE`),
  }
}
