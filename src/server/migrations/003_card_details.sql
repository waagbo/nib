ALTER TABLE cards ADD COLUMN description text NOT NULL DEFAULT '';
-- A calendar date, without a time or a time zone.
ALTER TABLE cards ADD COLUMN due_date date;
