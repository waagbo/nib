import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

// A due date is a day, not a moment: keep it as the text PostgreSQL sends.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function createPool(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString });
  // Without a listener, a dropped idle connection would stop the process.
  pool.on('error', (error) => console.error('Database connection lost:', error.message));
  return pool;
}

export async function transaction<T>(db: Db, work: (tx: Tx) => Promise<T>, begin = 'BEGIN'): Promise<T> {
  const tx = await db.connect();
  let broken = false;
  try {
    await tx.query(begin);
    const result = await work(tx);
    await tx.query('COMMIT');
    return result;
  } catch (error) {
    await tx.query('ROLLBACK').catch(() => {
      broken = true;
    });
    throw error;
  } finally {
    tx.release(broken);
  }
}

/** Applies the numbered SQL files that have not been applied yet. */
export async function migrate(db: Db): Promise<void> {
  const directory = new URL('./migrations/', import.meta.url);
  const files = (await readdir(directory)).filter((file) => /^\d+_.*\.sql$/.test(file));
  files.sort((a, b) => parseInt(a, 10) - parseInt(b, 10));

  await transaction(db, async (tx) => {
    // Two servers starting at once take turns.
    await tx.query('SELECT pg_advisory_xact_lock(727274)');
    await tx.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)');
    const { rows } = await tx.query<{ name: string }>('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map((row) => row.name));
    for (const file of files) {
      if (applied.has(file)) continue;
      await tx.query(await readFile(new URL(file, directory), 'utf8'));
      await tx.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    }
  });
}
