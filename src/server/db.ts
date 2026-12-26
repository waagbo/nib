import pg from "pg";

const schema = `
  create table if not exists users (
    id integer generated always as identity primary key,
    name text not null,
    email text not null,
    password_hash text not null
  );
  create unique index if not exists users_email_key on users (lower(email));

  create table if not exists sessions (
    token_hash text primary key,
    user_id integer not null references users (id) on delete cascade,
    expires_at timestamptz not null
  );

  create table if not exists boards (
    id integer generated always as identity primary key,
    name text not null,
    owner_id integer not null references users (id)
  );

  create table if not exists board_members (
    board_id integer not null references boards (id) on delete cascade,
    user_id integer not null references users (id) on delete cascade,
    primary key (board_id, user_id)
  );
  create index if not exists board_members_user_id on board_members (user_id);
`;

/** Creates whatever tables are missing. Existing data is kept. */
export async function prepareTables(pool: pg.Pool) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    // Servers starting at the same moment take turns.
    await client.query("select pg_advisory_xact_lock(hashtext('taskboard-prepare-tables'))");
    await client.query(schema);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
