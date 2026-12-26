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

  create table if not exists lists (
    id integer generated always as identity primary key,
    board_id integer not null references boards (id) on delete cascade,
    name text not null,
    position integer not null,
    -- Checked on commit, since Lists pass through each other's positions while they are moved.
    unique (board_id, position) deferrable initially deferred
  );

  create table if not exists cards (
    id integer generated always as identity primary key,
    list_id integer not null references lists (id) on delete cascade,
    title text not null,
    description text not null,
    due_date date,
    position integer not null,
    unique (list_id, position) deferrable initially deferred
  );
  -- Added separately, so that a database made before there were Assignees gets it too.
  alter table cards add column if not exists assignee_id integer references users (id) on delete set null;
`;

/** Runs `work` on one connection, keeping all of its changes or none of them. */
export async function inTransaction<T>(pool: pg.Pool, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

/** Creates whatever tables are missing. Existing data is kept. */
export async function prepareTables(pool: pg.Pool) {
  await inTransaction(pool, async (client) => {
    // Servers starting at the same moment take turns.
    await client.query("select pg_advisory_xact_lock(hashtext('taskboard-prepare-tables'))");
    await client.query(schema);
  });
}
