CREATE TABLE users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL
);
CREATE UNIQUE INDEX users_email ON users (lower(email));

CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE boards (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  owner_id integer NOT NULL REFERENCES users
);

-- The owner is a member too.
CREATE TABLE members (
  board_id integer NOT NULL REFERENCES boards ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (board_id, user_id)
);
CREATE INDEX members_user ON members (user_id);

-- Positions count from 0 without gaps within a board (lists) or a list (cards).
CREATE TABLE lists (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  board_id integer NOT NULL REFERENCES boards ON DELETE CASCADE,
  name text NOT NULL,
  position integer NOT NULL,
  UNIQUE (id, board_id)
);
CREATE INDEX lists_board ON lists (board_id);

-- board_id lets the database itself see to it that a card stays on its board, and that the assigned
-- person is a member of it: when they stop being one, the card has nobody.
CREATE TABLE cards (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  list_id integer NOT NULL,
  board_id integer NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  due_date date,
  assignee_id integer,
  position integer NOT NULL,
  FOREIGN KEY (list_id, board_id) REFERENCES lists (id, board_id) ON DELETE CASCADE,
  FOREIGN KEY (board_id, assignee_id) REFERENCES members (board_id, user_id) ON DELETE SET NULL (assignee_id)
);
CREATE INDEX cards_list ON cards (list_id);
CREATE INDEX cards_assignee ON cards (board_id, assignee_id);
