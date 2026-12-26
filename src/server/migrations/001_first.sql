CREATE TABLE users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text NOT NULL,
  email         text NOT NULL,
  password_hash text NOT NULL
);

-- The server compares email addresses without regard to case.
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE boards (
  id       integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name     text NOT NULL,
  owner_id integer NOT NULL REFERENCES users
);

-- The owner also has a row here.
CREATE TABLE board_members (
  board_id integer NOT NULL REFERENCES boards ON DELETE CASCADE,
  user_id  integer NOT NULL REFERENCES users ON DELETE CASCADE,
  PRIMARY KEY (board_id, user_id)
);

-- Positions count from 0 with no gaps. The constraints are deferred,
-- because a move changes several rows before the positions are unique again.
CREATE TABLE lists (
  id       integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  board_id integer NOT NULL REFERENCES boards ON DELETE CASCADE,
  name     text NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  UNIQUE (board_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE cards (
  id       integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  list_id  integer NOT NULL REFERENCES lists ON DELETE CASCADE,
  title    text NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  UNIQUE (list_id, position) DEFERRABLE INITIALLY DEFERRED
);
