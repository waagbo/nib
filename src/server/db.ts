import pg from "pg";
import { DatabaseUnavailable, HttpError } from "./errors.js";

export interface Queryable {
  query<Row extends pg.QueryResultRow>(sql: string, params?: unknown[]): Promise<pg.QueryResult<Row>>;
}

/** SQLSTATE classes and codes that mean "not now", not "wrong request" or "bug". */
const unavailableStates = /^(08|25006|25P03|28|3D|40001|40P01|53|55P03|57|58)/;

function translate(error: unknown): unknown {
  // Errors without a SQLSTATE come from the network or from a timeout of ours.
  if (!(error instanceof pg.DatabaseError)) return new DatabaseUnavailable(error);
  return unavailableStates.test(error.code ?? "") ? new DatabaseUnavailable(error) : error;
}

export function createDatabase(connectionString: string, timeoutMs: number) {
  const pool = new pg.Pool({
    connectionString,
    connectionTimeoutMillis: timeoutMs,
    // The database gives up first. The client's own limit is for a database
    // that no longer answers at all.
    statement_timeout: timeoutMs,
    lock_timeout: timeoutMs,
    idle_in_transaction_session_timeout: timeoutMs,
    query_timeout: timeoutMs + 500,
  });
  // Without these, a dropped connection would end the process.
  pool.on("error", () => {});
  pool.on("connect", (client) => client.on("error", () => {}));

  /**
   * Runs `work` in one transaction: all of it is saved, or none of it.
   * A failure rolls it back.
   */
  async function transaction<T>(work: (db: Queryable) => Promise<T>, mode = ""): Promise<T> {
    let client: pg.PoolClient;
    try {
      client = await pool.connect();
    } catch (error) {
      throw new DatabaseUnavailable(error);
    }
    const db: Queryable = {
      async query(sql, params) {
        try {
          return await client.query(sql, params);
        } catch (error) {
          throw translate(error);
        }
      },
    };
    try {
      await db.query(`BEGIN ${mode}`);
      const result = await work(db);
      await db.query("COMMIT").catch((error: unknown) => {
        // With no answer from the database, a change may or may not be saved.
        const silent = error instanceof DatabaseUnavailable && !(error.cause instanceof pg.DatabaseError);
        throw silent && !mode.includes("READ ONLY") ? new DatabaseUnavailable(error.cause, true) : error;
      });
      client.release();
      return result;
    } catch (error) {
      // After a refusal of ours the connection is fine. After anything else,
      // throw it away, which rolls back.
      const refused = error instanceof HttpError && !(error instanceof DatabaseUnavailable);
      const reusable = refused && (await client.query("ROLLBACK").then(() => true, () => false));
      client.release(!reusable);
      throw error;
    }
  }

  return { transaction, close: () => pool.end() };
}

export type Database = ReturnType<typeof createDatabase>;
