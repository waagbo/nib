import { sql, type Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

/** Applied in the order of their names. Never edit one that has landed; add the next. */
export const migrations: Record<string, Migration> = {
  '001_first_path': {
    async up(db: Kysely<any>) {
      const statements = [
        sql`create table users (
          id uuid primary key default gen_random_uuid(),
          name text not null,
          email text not null,
          password_hash text not null
        )`,
        sql`create unique index users_email on users (lower(email))`,
        sql`create table sessions (
          id_hash text primary key,
          user_id uuid not null references users on delete cascade,
          expires_at timestamptz not null
        )`,
        sql`create table boards (
          id uuid primary key default gen_random_uuid(),
          name text not null,
          owner_id uuid not null references users,
          created_at timestamptz not null default clock_timestamp()
        )`,
        sql`create table board_members (
          board_id uuid not null references boards on delete cascade,
          user_id uuid not null references users on delete cascade,
          primary key (board_id, user_id)
        )`,
        // Positions are checked at commit, so that a move may pass through duplicates.
        sql`create table lists (
          id uuid primary key default gen_random_uuid(),
          board_id uuid not null references boards on delete cascade,
          name text not null,
          position integer not null,
          unique (board_id, position) deferrable initially deferred
        )`,
        sql`create table cards (
          id uuid primary key default gen_random_uuid(),
          list_id uuid not null references lists on delete cascade,
          title text not null,
          description text not null default '',
          due_date date,
          assignee_id uuid references users on delete set null,
          position integer not null,
          unique (list_id, position) deferrable initially deferred
        )`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  },
};
