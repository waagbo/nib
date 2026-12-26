import { Kysely, PostgresDialect, type Generated } from 'kysely';
import { Migrator, type Migration } from 'kysely/migration';
import pg from 'pg';
import { migrations } from './migrations.js';

export interface Database {
  users: { id: Generated<number>; name: string; email: string; password_hash: string };
  sessions: { id_hash: string; user_id: number; expires_at: Date };
  boards: { id: Generated<number>; name: string; owner_id: number };
  members: { board_id: number; user_id: number };
  lists: { id: Generated<number>; board_id: number; name: string; position: number };
  cards: { id: Generated<number>; list_id: number; title: string; position: number };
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
