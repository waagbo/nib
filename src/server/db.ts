import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { unavailable } from './errors.js';

/** How long one request may spend on database work. */
const DATABASE_TIMEOUT_MS = 5000;

/** What is left of that time for one request. Time between its transactions does not count. */
export interface TimeBudget {
  msLeft: number;
}

export const timeBudget = (): TimeBudget => ({ msLeft: DATABASE_TIMEOUT_MS });

const UNDEFINED_TABLE = '42P01';

export type Sql = <Row extends pg.QueryResultRow>(text: string, values?: unknown[]) => Promise<Row[]>;

const MIGRATIONS = new URL('../../migrations/', import.meta.url);

export class Database {
  private readonly pool: pg.Pool;
  private prepared: Promise<void> | undefined;

  constructor(connectionString: string) {
    this.pool = new pg.Pool({
      connectionString,
      connectionTimeoutMillis: DATABASE_TIMEOUT_MS,
      statement_timeout: DATABASE_TIMEOUT_MS,
      idle_in_transaction_session_timeout: DATABASE_TIMEOUT_MS,
    });
    // A lost connection must not stop the process. The query that uses it reports the failure.
    this.pool.on('error', () => {});
    this.pool.on('connect', (client) => client.on('error', () => {}));
  }

  /** Creates and updates the tables. Safe to call often; it retries after a failure. */
  prepare(): Promise<void> {
    this.prepared ??= this.run(Date.now() + DATABASE_TIMEOUT_MS, 'BEGIN', migrate).catch((error: unknown) => {
      this.prepared = undefined;
      throw error;
    });
    return this.prepared;
  }

  /**
   * Runs `work` in one transaction, which is rolled back unless `work` succeeds.
   * Gives up with a 503 when `budget` is used up, or when the database cannot be reached.
   * A `snapshot` transaction only reads, and sees one state of the database throughout.
   */
  async transaction<T>(budget: TimeBudget, work: (sql: Sql) => Promise<T>, mode?: 'snapshot'): Promise<T> {
    const started = Date.now();
    const deadline = started + budget.msLeft;
    const begin = mode === 'snapshot' ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN';
    const attempt = async () => {
      await withDeadline(deadline, this.prepare());
      return this.run(deadline, begin, work);
    };
    try {
      return await attempt().catch((error: unknown) => {
        // The database was emptied since it was prepared. Nothing was committed, so try once more.
        if (!(error instanceof pg.DatabaseError && error.code === UNDEFINED_TABLE)) throw error;
        this.prepared = undefined;
        return attempt();
      });
    } finally {
      budget.msLeft -= Date.now() - started;
    }
  }

  close(): Promise<void> {
    return this.pool.end();
  }

  private async run<T>(deadline: number, begin: string, work: (sql: Sql) => Promise<T>): Promise<T> {
    const connecting = this.pool.connect();
    let client: pg.PoolClient;
    try {
      client = await withDeadline(deadline, connecting);
    } catch (error) {
      connecting.then(
        (late) => late.release(),
        () => {},
      );
      throw unavailable(error);
    }

    const sql: Sql = async (text, values) => {
      try {
        return (await client.query(text, values)).rows;
      } catch (error) {
        throw isOutage(error) ? unavailable(error) : error;
      }
    };

    let broken = false;
    try {
      return await withDeadline(
        deadline,
        (async () => {
          await sql(begin);
          const result = await work(sql);
          await sql('COMMIT');
          return result;
        })(),
      );
    } catch (error) {
      // Closing the connection makes the server roll back, without waiting for an answer from it.
      broken = true;
      throw error;
    } finally {
      client.release(broken);
    }
  }
}

/** True when a query failed because of the database's state, not because of the query. */
function isOutage(error: unknown): boolean {
  // Anything that is not an answer from PostgreSQL is a failure of the connection.
  if (!(error instanceof pg.DatabaseError)) return true;
  return /^(08|28|3D|53|57|58)|^(25006|40001|40P01|55P03)$/.test(error.code ?? '');
}

function withDeadline<T>(deadline: number, promise: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(unavailable(new Error('database timeout'))), Math.max(0, deadline - Date.now()));
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

async function migrate(sql: Sql): Promise<void> {
  await sql(`SELECT pg_advisory_xact_lock(hashtext('taskboard:migrate'))`);
  await sql(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)`);
  const applied = new Set((await sql<{ name: string }>('SELECT name FROM schema_migrations')).map((row) => row.name));
  for (const name of (await readdir(MIGRATIONS)).filter((file) => file.endsWith('.sql')).sort()) {
    if (applied.has(name)) continue;
    await sql(await readFile(new URL(name, MIGRATIONS), 'utf8'));
    await sql('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
  }
}
