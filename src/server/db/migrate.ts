import { Migrator } from 'kysely/migration';
import type { Database } from './database.js';
import { migrations } from './migrations.js';

/** Brings the tables up to date. Safe on every start, also when two servers start at once. */
export async function migrate(db: Database): Promise<void> {
  const migrator = new Migrator({ db, provider: { getMigrations: async () => migrations } });
  const { error } = await migrator.migrateToLatest();
  if (error) throw error;
}
