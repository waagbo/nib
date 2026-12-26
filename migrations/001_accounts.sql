create table users (
  id integer generated always as identity primary key,
  name text not null,
  email text not null unique,
  password_hash text not null
);

create table sessions (
  token_hash bytea primary key,
  user_id integer not null references users on delete cascade,
  expires_at timestamptz not null
);
