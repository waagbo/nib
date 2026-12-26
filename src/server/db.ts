import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const migrationsDir = new URL('./migrations/', import.meta.url);

export function connect(databaseUrl: string) {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  // Without a handler, the loss of an idle connection stops the process.
  pool.on('error', (error) => console.error('database connection lost:', error.message));
  return pool;
}

export async function transaction<T>(pool: pg.Pool, work: (db: pg.PoolClient) => Promise<T>) {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => (broken = true));
    throw error;
  } finally {
    client.release(broken);
  }
}

/** Applies each numbered SQL file that the database does not have yet. */
export async function migrate(pool: pg.Pool) {
  const files = (await readdir(migrationsDir)).filter((file) => file.endsWith('.sql')).sort();
  await transaction(pool, async (db) => {
    // Two servers that start at the same time must not both apply a file.
    await db.query(`SELECT pg_advisory_xact_lock(hashtext('taskboard:migrate'))`);
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)');
    const { rows } = await db.query<{ name: string }>('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map((row) => row.name));
    for (const file of files.filter((name) => !applied.has(name))) {
      await db.query(await readFile(new URL(file, migrationsDir), 'utf8'));
      await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    }
  });
}
