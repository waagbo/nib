create table users (
  id integer generated always as identity primary key,
  name text not null,
  email text not null,
  password_hash text not null
);
create unique index users_email_key on users (lower(email));

-- The id is a SHA-256 of the session ID in the cookie, so a copy of this table
-- cannot be used to sign in.
create table sessions (
  id_hash bytea primary key,
  user_id integer not null references users on delete cascade
);

create table boards (
  id integer generated always as identity primary key,
  name text not null,
  owner_id integer not null references users
);

-- The owner has a row here too.
create table members (
  board_id integer not null references boards on delete cascade,
  user_id integer not null references users on delete cascade,
  primary key (board_id, user_id)
);

-- Positions run from 0 without gaps. The constraints are checked at commit, so
-- that a transaction can renumber freely.
create table lists (
  id integer generated always as identity primary key,
  board_id integer not null references boards on delete cascade,
  name text not null,
  position integer not null,
  unique (board_id, position) deferrable initially deferred
);

create table cards (
  id integer generated always as identity primary key,
  list_id integer not null references lists on delete cascade,
  title text not null,
  description text not null default '',
  due_date date,
  assignee_id integer references users on delete set null,
  position integer not null,
  unique (list_id, position) deferrable initially deferred
);
