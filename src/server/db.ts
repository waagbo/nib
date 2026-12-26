import pg from 'pg';

// Keep dates as "YYYY-MM-DD" text. A Date object would shift them by the time zone.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function connect(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString });
  // An idle connection that breaks must not take the server down with it.
  pool.on('error', (error) => console.error('Database connection lost:', error.message));
  return pool;
}

export async function transaction<T>(db: Db, work: (tx: Tx) => Promise<T>): Promise<T> {
  const tx = await db.connect();
  let broken = false;
  try {
    await tx.query('BEGIN');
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

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    email text NOT NULL UNIQUE,
    password_hash text NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
  );
  CREATE TABLE IF NOT EXISTS boards (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    owner_id integer NOT NULL REFERENCES users
  );
  CREATE TABLE IF NOT EXISTS board_members (
    board_id integer NOT NULL REFERENCES boards ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
    PRIMARY KEY (board_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS lists (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    board_id integer NOT NULL REFERENCES boards ON DELETE CASCADE,
    name text NOT NULL,
    position integer NOT NULL
  );
  CREATE TABLE IF NOT EXISTS cards (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    list_id integer NOT NULL REFERENCES lists ON DELETE CASCADE,
    title text NOT NULL,
    description text NOT NULL DEFAULT '',
    due_date date,
    assignee_id integer REFERENCES users ON DELETE SET NULL,
    position integer NOT NULL
  );
  CREATE INDEX IF NOT EXISTS board_members_user ON board_members (user_id);
  CREATE INDEX IF NOT EXISTS lists_board ON lists (board_id);
  CREATE INDEX IF NOT EXISTS cards_list ON cards (list_id);
`;

export async function prepareTables(db: Db): Promise<void> {
  await transaction(db, async (tx) => {
    // Two servers starting at once would otherwise race to create the same table.
    await tx.query('SELECT pg_advisory_xact_lock(727274)');
    await tx.query(SCHEMA);
    await tx.query('DELETE FROM sessions WHERE expires_at < now()');
  });
}
