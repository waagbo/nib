-- The assigned member of a card. The server makes sure that this is a member of the board.
ALTER TABLE cards ADD COLUMN assignee_id integer REFERENCES users ON DELETE SET NULL;
