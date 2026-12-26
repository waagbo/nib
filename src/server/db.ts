import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { AppError } from './errors.js';

// A due date is a day, not a moment: keep it as the text PostgreSQL sends.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

const CONNECT_TIMEOUT = 5_000;
const QUERY_TIMEOUT = 10_000;
const MIGRATIONS = new URL('../../migrations/', import.meta.url);

/** What the pool and a transaction both do. */
export interface Queryable {
  query<Row extends pg.QueryResultRow = any>(sql: string, values?: unknown[]): Promise<pg.QueryResult<Row>>;
}

export function openDatabase(url: string) {
  const pool = new pg.Pool({
    connectionString: url,
    connectionTimeoutMillis: CONNECT_TIMEOUT,
    query_timeout: QUERY_TIMEOUT,
    statement_timeout: QUERY_TIMEOUT,
    idle_in_transaction_session_timeout: QUERY_TIMEOUT,
  });
  // A lost connection must not stop the server: the query that needed it fails instead.
  pool.on('error', () => {});
  pool.on('connect', (client) => client.on('error', () => {}));

  async function transaction<T>(work: (tx: Queryable) => Promise<T>, begin = 'BEGIN'): Promise<T> {
    const client = await pool.connect();
    let broken = false;
    try {
      await client.query(begin);
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      // After a timeout or a lost connection, the connection cannot be used again.
      if (error instanceof AppError || error instanceof pg.DatabaseError) {
        await client.query('ROLLBACK').catch(() => (broken = true));
      } else {
        broken = true;
      }
      throw error;
    } finally {
      client.release(broken);
    }
  }

  return {
    query: <Row extends pg.QueryResultRow = any>(sql: string, values: unknown[] = []) =>
      pool.query<Row>(sql, values),
    transaction,
    migrate: () =>
      transaction(async (tx) => {
        await tx.query(`SELECT pg_advisory_xact_lock(hashtext('taskboard.migrations'))`);
        await tx.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)');
        const done = new Set((await tx.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
        for (const name of (await readdir(MIGRATIONS)).sort()) {
          if (done.has(name)) continue;
          await tx.query(await readFile(new URL(name, MIGRATIONS), 'utf8'));
          await tx.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
        }
      }),
    close: () => pool.end(),
  };
}

export type Database = ReturnType<typeof openDatabase>;
