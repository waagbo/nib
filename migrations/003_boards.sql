CREATE TABLE boards (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  owner_id integer NOT NULL REFERENCES users
);

CREATE TABLE members (
  board_id integer NOT NULL REFERENCES boards ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  added integer GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (board_id, user_id)
);
CREATE INDEX ON members (user_id);
