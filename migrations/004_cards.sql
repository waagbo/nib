CREATE TABLE cards (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  list_id integer NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  -- Deferred, so Cards can change places within a transaction.
  UNIQUE (list_id, position) DEFERRABLE INITIALLY DEFERRED
);
