ALTER TABLE cards
  -- A calendar date: no time, no timezone.
  ADD COLUMN due_date date,
  -- A Member of the Card's Board; the server keeps it so.
  ADD COLUMN assignee_id integer REFERENCES users (id) ON DELETE SET NULL;
