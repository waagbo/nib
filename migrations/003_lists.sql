CREATE TABLE lists (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  board_id integer NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
  name text NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  -- Deferred, so Lists can change places within a transaction.
  UNIQUE (board_id, position) DEFERRABLE INITIALLY DEFERRED
);
