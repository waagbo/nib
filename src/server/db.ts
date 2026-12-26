import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

// A due date is a day, not a moment: keep it as the text "2027-03-01".
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

/** No database call waits longer than this. */
export const TIMEOUT_MS = 10_000;

/** The pool, or one connection of it inside a transaction. */
export type Queryable = Pick<pg.Pool, 'query'>;

export function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString,
    connectionTimeoutMillis: TIMEOUT_MS,
    query_timeout: TIMEOUT_MS,
    statement_timeout: TIMEOUT_MS,
    // A server that stops mid-transaction must not keep a board locked.
    idle_in_transaction_session_timeout: TIMEOUT_MS * 2,
    keepAlive: true,
  });
  // An idle connection that breaks is dropped by the pool; without a listener it would end the process.
  pool.on('error', (error) => console.error(`Database connection lost: ${error.message}`));
  return pool;
}

/** Whether an error means the database could not be reached or did not answer, rather than refused the statement. */
export function isUnavailable(error: unknown): boolean {
  // Connection failure, out of resources, shutting down or cancelled, system error, database gone.
  if (error instanceof pg.DatabaseError) return /^(08|53|57|58|3D)/.test(error.code ?? '');
  return error instanceof Error && /timeout|terminated|ECONN|EPIPE|ETIMEDOUT|EHOSTUNREACH|ENOTFOUND|EAI_AGAIN|not queryable/i.test(
    `${(error as NodeJS.ErrnoException).code ?? ''} ${error.message}`,
  );
}

export async function transaction<T>(pool: pg.Pool, work: (client: pg.PoolClient) => Promise<T>, begin = 'BEGIN'): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  // A connection that breaks while checked out also reports it as an event.
  const ignore = () => {};
  client.on('error', ignore);
  try {
    await client.query(begin);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    // If the database did not answer, a ROLLBACK would wait as long again: drop the connection instead.
    if (isUnavailable(error)) broken = error as Error;
    else await client.query('ROLLBACK').catch((failure: Error) => (broken = failure));
    throw error;
  } finally {
    client.off('error', ignore);
    client.release(broken);
  }
}

const migrations = new URL('../../migrations/', import.meta.url);

/** Applies the numbered SQL files that this database has not had yet. */
export async function migrate(pool: pg.Pool): Promise<void> {
  const files = (await readdir(migrations)).filter((file) => file.endsWith('.sql')).sort();
  await transaction(pool, async (client) => {
    // Two servers that start together take turns.
    await client.query('SELECT pg_advisory_xact_lock(4207)');
    await client.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)');
    const { rows } = await client.query<{ name: string }>('SELECT name FROM migrations');
    const applied = new Set(rows.map((row) => row.name));
    for (const file of files.filter((file) => !applied.has(file))) {
      await client.query(await readFile(new URL(file, migrations), 'utf8'));
      await client.query('INSERT INTO migrations (name) VALUES ($1)', [file]);
    }
  });
}
