import { readdir, readFile } from 'node:fs/promises';
import type { Socket } from 'node:net';
import pg from 'pg';
import { DatabaseUnavailable } from './errors.js';

/** What a request may spend on the database, waiting for a connection included. */
const REQUEST_DEADLINE_MS = 5_000;
const MIGRATION_DEADLINE_MS = 30_000;
const GOODBYE_DEADLINE_MS = 5_000;

// A `date` is a calendar day. Keep it as text, so no time zone can move it.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export type Transaction = Pick<pg.ClientBase, 'query'>;

type RunTransaction = <T>(work: (tx: Transaction) => Promise<T>) => Promise<T>;

export interface Database {
  /** Runs `work` in one transaction: all of it is saved, or none of it. */
  transaction: RunTransaction;
  /** A transaction that only reads, and sees everything as it was at one moment. */
  snapshot: RunTransaction;
  /** For a request that needs several transactions: they share the time one request may take. */
  forRequest(): RunTransaction;
  close(): Promise<void>;
}

/** The connection under a client, which pg does not have in its types. */
function socketOf(client: pg.ClientBase) {
  return (client as unknown as { connection: { stream: Socket } }).connection.stream;
}

/** Drops the socket at once. A graceful goodbye would wait on a database that does not answer. */
const cutOff = (client: pg.ClientBase) => void socketOf(client).destroy();

/** Errors that mean the database could not do the work now, as opposed to refusing it. */
function meansUnavailable(error: unknown, connectionLost: boolean) {
  if (error instanceof pg.DatabaseError) return /^(08|53|57|25P03)/.test(error.code ?? '');
  return connectionLost;
}

export function openDatabase(connectionString: string): Database {
  const pool = new pg.Pool({
    connectionString,
    connectionTimeoutMillis: REQUEST_DEADLINE_MS,
    keepAlive: true,
    // PostgreSQL gives up too, so that nothing keeps a lock after we stopped waiting.
    statement_timeout: REQUEST_DEADLINE_MS,
    idle_in_transaction_session_timeout: REQUEST_DEADLINE_MS,
  });
  // An idle connection that drops is replaced by the pool. Without a listener it ends the process.
  pool.on('error', () => {});

  async function run<T>(work: (tx: Transaction) => Promise<T>, started: (client: pg.PoolClient) => boolean, begin: string) {
    let client: pg.PoolClient;
    try {
      client = await pool.connect();
    } catch (error) {
      throw new DatabaseUnavailable(error);
    }
    if (!started(client)) {
      client.release();
      throw new DatabaseUnavailable();
    }
    let connectionLost = false;
    const lost = () => {
      connectionLost = true;
    };
    client.on('error', lost);
    socketOf(client).once('close', lost);
    let broken = false;
    try {
      await client.query(begin);
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        broken = true;
      }
      // pg reports a query on a dead connection before the socket says it closed.
      if (meansUnavailable(error, connectionLost || broken)) throw new DatabaseUnavailable(error);
      throw error;
    } finally {
      socketOf(client).removeListener('close', lost);
      client.removeListener('error', lost);
      client.release(broken);
    }
  }

  function transactionBefore<T>(expiresAt: number, work: (tx: Transaction) => Promise<T>, begin = 'BEGIN') {
    return new Promise<T>((resolve, reject) => {
      const left = expiresAt - Date.now();
      if (left <= 0) return reject(new DatabaseUnavailable());
      let client: pg.PoolClient | undefined;
      let expired = false;
      const deadline = setTimeout(() => {
        expired = true;
        reject(new DatabaseUnavailable());
        if (client) cutOff(client);
      }, left);
      run(work, (connected) => {
        if (!expired) client = connected;
        return !expired;
      }, begin)
        .then(resolve, reject)
        .finally(() => {
          clearTimeout(deadline);
          client = undefined;
        });
    });
  }

  const forRequest = (): RunTransaction => {
    const expiresAt = Date.now() + REQUEST_DEADLINE_MS;
    return (work) => transactionBefore(expiresAt, work);
  };

  return {
    transaction: (work) => forRequest()(work),
    snapshot: (work) =>
      transactionBefore(Date.now() + REQUEST_DEADLINE_MS, work, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'),
    forRequest,
    close: () => pool.end(),
  };
}

/** Applies the numbered SQL files that this database has not had yet. */
export async function migrate(connectionString: string) {
  const directory = new URL('../../migrations/', import.meta.url);
  const files = (await readdir(directory)).filter((file) => file.endsWith('.sql')).sort();
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: REQUEST_DEADLINE_MS });
  client.on('error', () => {});
  let deadline: NodeJS.Timeout | undefined;
  try {
    await client.connect();
    deadline = setTimeout(() => cutOff(client), MIGRATION_DEADLINE_MS);
    await client.query('BEGIN');
    // One server at a time, when several start together.
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('taskboard migrations'))`);
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)');
    const applied = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((row) => row.name));
    for (const file of files.filter((name) => !applied.has(name))) {
      await client.query(await readFile(new URL(file, directory), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    }
    await client.query('COMMIT');
  } finally {
    clearTimeout(deadline);
    // Closing without COMMIT rolls back. The goodbye has a limit of its own.
    const goodbye = setTimeout(() => cutOff(client), GOODBYE_DEADLINE_MS);
    await client.end().catch(() => {});
    clearTimeout(goodbye);
  }
}
