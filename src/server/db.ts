import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

// Keep dates as 2027-03-01, without a time or a time zone.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function createPool(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString });
  // An idle connection that drops must not take the server down.
  pool.on('error', (error) => console.error('Database connection lost:', error.message));
  return pool;
}

export async function transaction<T>(
  db: Db,
  work: (tx: Tx) => Promise<T>,
  begin = 'BEGIN',
): Promise<T> {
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

/** Applies the numbered SQL files that this database has not had yet. */
export async function migrate(db: Db): Promise<void> {
  const folder = new URL('./migrations/', import.meta.url);
  const files = (await readdir(folder)).filter((file) => /^\d+.*\.sql$/.test(file)).sort();
  await transaction(db, async (tx) => {
    // Two servers starting at once take turns.
    await tx.query('SELECT pg_advisory_xact_lock(727001)');
    await tx.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)');
    const { rows } = await tx.query<{ name: string }>('SELECT name FROM migrations');
    const applied = new Set(rows.map((row) => row.name));
    for (const file of files) {
      if (applied.has(file)) continue;
      await tx.query(await readFile(new URL(file, folder), 'utf8'));
      await tx.query('INSERT INTO migrations (name) VALUES ($1)', [file]);
    }
  });
}
