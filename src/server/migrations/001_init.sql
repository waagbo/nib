CREATE TABLE users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text NOT NULL,
  -- Stored in lower case, so one email belongs to one account.
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL
);

CREATE TABLE sessions (
  -- SHA-256 of the cookie value: a copy of this table logs nobody in.
  token_hash bytea PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE boards (
  id       integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name     text NOT NULL,
  owner_id integer NOT NULL REFERENCES users (id)
);

-- The owner is a member too.
CREATE TABLE board_members (
  board_id integer NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
  user_id  integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (board_id, user_id)
);
CREATE INDEX ON board_members (user_id);

CREATE TABLE lists (
  id       integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  board_id integer NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
  name     text NOT NULL,
  position integer NOT NULL
);
CREATE INDEX ON lists (board_id);

CREATE TABLE cards (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  list_id     integer NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  title       text NOT NULL,
  description text NOT NULL DEFAULT '',
  due_date    date,
  assignee_id integer REFERENCES users (id) ON DELETE SET NULL,
  position    integer NOT NULL
);
CREATE INDEX ON cards (list_id);
