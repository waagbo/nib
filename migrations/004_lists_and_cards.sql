CREATE TABLE lists (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  board_id integer NOT NULL REFERENCES boards ON DELETE CASCADE,
  name text NOT NULL,
  position integer NOT NULL,
  UNIQUE (id, board_id)
);
CREATE INDEX ON lists (board_id);

-- board_id repeats the list's board, so that the database itself holds two rules:
-- a card stays on its board, and only a member of that board can have it.
CREATE TABLE cards (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  board_id integer NOT NULL,
  list_id integer NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  due_date date,
  assignee_id integer,
  position integer NOT NULL,
  FOREIGN KEY (list_id, board_id) REFERENCES lists (id, board_id) ON DELETE CASCADE,
  FOREIGN KEY (board_id, assignee_id) REFERENCES members (board_id, user_id) ON DELETE SET NULL (assignee_id)
);
CREATE INDEX ON cards (list_id);
CREATE INDEX ON cards (board_id, assignee_id);
