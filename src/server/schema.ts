import { transaction, type Db } from "./db.js";

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text NOT NULL,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL
);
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
CREATE INDEX IF NOT EXISTS board_members_user ON board_members (user_id);
CREATE TABLE IF NOT EXISTS lists (
  id       integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  board_id integer NOT NULL REFERENCES boards ON DELETE CASCADE,
  name     text NOT NULL,
  position integer NOT NULL
);
CREATE INDEX IF NOT EXISTS lists_board ON lists (board_id);
CREATE TABLE IF NOT EXISTS cards (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  list_id     integer NOT NULL REFERENCES lists ON DELETE CASCADE,
  title       text NOT NULL,
  description text NOT NULL DEFAULT '',
  due_date    date,
  assignee_id integer REFERENCES users ON DELETE SET NULL,
  position    integer NOT NULL
);
CREATE INDEX IF NOT EXISTS cards_list ON cards (list_id);
`;

export async function prepareTables(db: Db): Promise<void> {
  await transaction(db, async (tx) => {
    // Two servers starting at once must not create the tables at the same time.
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('taskboard.schema'))");
    await tx.query(schema);
  });
}
