import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { HttpError } from "./errors.js";

// Dates stay the text the database holds: a due date has no time zone.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export type Query = <Row extends pg.QueryResultRow = any>(sql: string, params?: unknown[]) => Promise<Row[]>;

export interface Database {
  query: Query;
  /** Runs `work` in one transaction: all of it is kept, or none. */
  transaction<T>(work: (query: Query) => Promise<T>, begin?: string): Promise<T>;
  close(): Promise<void>;
}

export function openDatabase(connectionString: string): Database {
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    // Together these keep a lost database from holding a request for 10 seconds.
    connectionTimeoutMillis: 3000,
    statement_timeout: 3500,
    query_timeout: 4000,
    // Should this server vanish from the network mid-change, the database ends
    // the change itself, so that its locks do not stay.
    idle_in_transaction_session_timeout: 5000,
    keepAlive: true,
  });
  // A dropped connection must not end the process; the next query reports it.
  pool.on("error", () => {});
  pool.on("connect", (client) => client.on("error", () => {}));

  const run = (target: pg.Pool | pg.PoolClient): Query =>
    async (sql, params) => (await target.query(sql, params as any[])).rows as any;

  return {
    async query(sql, params) {
      const client = await pool.connect();
      try {
        const rows = await run(client)(sql, params);
        client.release();
        return rows as any;
      } catch (error) {
        // A connection that timed out may still be busy, so it is not reused.
        client.release(!(error as { severity?: string }).severity);
        throw error;
      }
    },
    async transaction(work, begin = "BEGIN") {
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query(begin);
        const result = await work(run(client));
        await client.query("COMMIT");
        return result;
      } catch (error) {
        const fromServer = (error as { severity?: string }).severity !== undefined;
        const fromDriver = !fromServer && !(error instanceof HttpError);
        // Closing the connection rolls back by itself.
        if (fromDriver) broken = true;
        else await client.query("ROLLBACK").catch(() => { broken = true; });
        throw error;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

const MIGRATIONS = new URL("../../migrations/", import.meta.url);

/** Applies the numbered SQL files that this database does not have yet. */
export async function migrate(db: Database) {
  const files = (await readdir(MIGRATIONS)).filter((f) => f.endsWith(".sql")).sort();
  await db.transaction(async (query) => {
    // Two servers starting at once take turns.
    await query("SELECT pg_advisory_xact_lock(hashtext('taskboard migrations'))");
    await query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)");
    const done = new Set((await query("SELECT name FROM schema_migrations")).map((r) => r.name));
    for (const file of files.filter((f) => !done.has(f))) {
      await query(await readFile(new URL(file, MIGRATIONS), "utf8"));
      await query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
    }
  });
}
