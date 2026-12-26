create table boards (
  id integer generated always as identity primary key,
  name text not null,
  owner_id integer not null references users
);

create table members (
  board_id integer not null references boards on delete cascade,
  user_id integer not null references users on delete cascade,
  -- Members are shown in the order they joined.
  joined integer generated always as identity,
  primary key (board_id, user_id)
);

create index on members (user_id);

create table lists (
  id integer generated always as identity primary key,
  board_id integer not null references boards on delete cascade,
  name text not null,
  position integer not null
);

create index on lists (board_id);

create table cards (
  id integer generated always as identity primary key,
  list_id integer not null references lists on delete cascade,
  title text not null,
  description text not null default '',
  due_date date,
  assignee_id integer references users on delete set null,
  position integer not null
);

create index on cards (list_id);
