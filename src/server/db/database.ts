import { Kysely, PostgresDialect, type Generated } from 'kysely';
import pg from 'pg';

// A due date is a plain date with no time zone, so keep it as the text PostgreSQL sends.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export interface Schema {
  users: { id: Generated<string>; name: string; email: string; password_hash: string };
  sessions: { id_hash: string; user_id: string; expires_at: Date };
  boards: { id: Generated<string>; name: string; owner_id: string; created_at: Generated<Date> };
  /** Every member of a board, the owner included. */
  board_members: { board_id: string; user_id: string };
  lists: { id: Generated<string>; board_id: string; name: string; position: number };
  cards: {
    id: Generated<string>;
    list_id: string;
    title: string;
    description: Generated<string>;
    due_date: string | null;
    assignee_id: string | null;
    position: number;
  };
}

export type Database = Kysely<Schema>;

export function openDatabase(url: string, onError: (error: Error) => void): Database {
  const pool = new pg.Pool({ connectionString: url });
  // Without a listener, a dropped idle connection would end the process.
  pool.on('error', onError);
  return new Kysely<Schema>({ dialect: new PostgresDialect({ pool }) });
}
