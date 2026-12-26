import { Kysely, PostgresDialect, type ColumnType, type Generated } from 'kysely';
import { Migrator, type Migration } from 'kysely/migration';
import pg from 'pg';
import { migrations } from './migrations.js';

export interface Database {
  users: { id: Generated<number>; name: string; email: string; password_hash: string };
  sessions: { id_hash: string; user_id: number; expires_at: Date };
  boards: { id: Generated<number>; name: string; owner_id: number };
  members: { board_id: number; user_id: number };
  lists: { id: Generated<number>; board_id: number; name: string; position: number };
  cards: {
    id: Generated<number>; list_id: number; title: string; position: number;
    description: Generated<string>;
    /** A Member of the Board, or null. */
    assignee_id: ColumnType<number | null, number | null | undefined, number | null>;
    /** Read it with to_char: the driver makes a `date` into a time of the local zone. */
    due_date: ColumnType<string | null, string | null | undefined, string | null>;
  };
}

export type Db = Kysely<Database>;

/** Connects, and prepares the tables. */
export async function openDatabase(connectionString: string): Promise<Db> {
  const db: Db = new Kysely<Database>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString }) }),
  });
  const migrator = new Migrator({
    db,
    provider: { getMigrations: async (): Promise<Record<string, Migration>> => migrations },
  });
  const { error } = await migrator.migrateToLatest();
  if (error) {
    await db.destroy();
    throw error;
  }
  return db;
}
