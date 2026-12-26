import pg from 'pg'

/**
 * The tables, written so that running them again changes nothing. Later changes
 * to an existing table go at the end, in the same style
 * (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`).
 */
const schema = `
  CREATE TABLE IF NOT EXISTS users (
    id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name          text NOT NULL,
    email         text NOT NULL,
    password_hash text NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (lower(email));

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    user_id    integer NOT NULL REFERENCES users ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
  );

  CREATE TABLE IF NOT EXISTS boards (
    id       integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name     text NOT NULL,
    owner_id integer NOT NULL REFERENCES users
  );

  CREATE TABLE IF NOT EXISTS board_members (
    board_id integer NOT NULL REFERENCES boards ON DELETE CASCADE,
    user_id  integer NOT NULL REFERENCES users ON DELETE CASCADE,
    PRIMARY KEY (board_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS board_members_user_id ON board_members (user_id);
`

export async function openDatabase(connectionString: string): Promise<pg.Pool> {
  const pool = new pg.Pool({ connectionString })
  // An idle connection that drops (say PostgreSQL restarts) must not end the process.
  pool.on('error', (error) => console.error('Lost a database connection:', error.message))

  try {
    await prepareTables(pool)
  } catch (error) {
    await pool.end()
    throw error
  }
  return pool
}

async function prepareTables(pool: pg.Pool) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // Two servers starting at once would otherwise race to create the same table.
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('taskboard:tables'))`)
    await client.query(schema)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
