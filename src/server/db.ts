import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'

export type Db = pg.Pool | pg.PoolClient

const migrationsDir = new URL('../../migrations/', import.meta.url)

export function connect(databaseUrl: string) {
  const pool = new pg.Pool({ connectionString: databaseUrl })
  // An idle connection that drops must not take the server down with it.
  pool.on('error', (error) => console.error('Database connection lost:', error.message))
  return pool
}

export async function transaction<T>(pool: pg.Pool, work: (db: pg.PoolClient) => Promise<T>) {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const result = await work(db)
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally {
    db.release()
  }
}

/** Applies the numbered SQL files that this database has not had yet. */
export async function migrate(pool: pg.Pool) {
  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort()
  await transaction(pool, async (db) => {
    // Two servers starting at once take turns.
    await db.query('SELECT pg_advisory_xact_lock(727274)')
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)')
    const applied = await db.query('SELECT name FROM schema_migrations')
    const done = new Set(applied.rows.map((row) => row.name))
    for (const file of files) {
      if (done.has(file)) continue
      await db.query(await readFile(new URL(file, migrationsDir), 'utf8'))
      await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file])
    }
  })
}
