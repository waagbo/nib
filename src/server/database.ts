import pg from "pg";

/** Applied in order, once each. Add new steps at the end; never edit one that has shipped. */
const migrations = [
  `
  CREATE TABLE users (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL
  );
  CREATE UNIQUE INDEX users_email_key ON users (lower(email));
  CREATE TABLE sessions (
    token_hash text PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
  );
  `,
  `
  CREATE TABLE boards (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    owner_id integer NOT NULL REFERENCES users
  );
  CREATE TABLE board_members (
    board_id integer NOT NULL REFERENCES boards ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
    PRIMARY KEY (board_id, user_id)
  );
  CREATE INDEX board_members_user_id ON board_members (user_id);
  `,
];

export async function openDatabase(connectionString: string): Promise<pg.Pool> {
  const pool = new pg.Pool({ connectionString });
  // An idle connection that drops is replaced on the next query; without a listener it would end the process.
  pool.on("error", (error) => console.error("Database connection lost:", error.message));
  try {
    await migrate(pool);
  } catch (error) {
    await pool.end();
    throw error;
  }
  return pool;
}

async function migrate(pool: pg.Pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Two servers starting at once must not both apply a step.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('taskboard:migrate'))");
    await client.query("CREATE TABLE IF NOT EXISTS migrations (step integer PRIMARY KEY)");
    const { rows } = await client.query("SELECT coalesce(max(step), 0) AS step FROM migrations");
    for (let step = rows[0].step; step < migrations.length; step++) {
      await client.query(migrations[step]!);
      await client.query("INSERT INTO migrations (step) VALUES ($1)", [step + 1]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
