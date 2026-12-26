CREATE TABLE boards (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  owner_id integer NOT NULL REFERENCES users (id)
);

-- The Owner has a row here too.
CREATE TABLE board_members (
  board_id integer NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (board_id, user_id)
);

CREATE INDEX board_members_user_id ON board_members (user_id);
