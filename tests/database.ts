import { randomBytes } from 'node:crypto';
import postgres from 'postgres';

/**
 * A new, empty schema in the DATABASE_URL database, so tests never touch data
 * they did not create. `url` connects with that schema as its search path.
 */
export async function createTestSchema() {
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error('DATABASE_URL is not set');

  const schema = `taskboard_test_${randomBytes(6).toString('hex')}`;
  const admin = postgres(base, { max: 1, onnotice: () => {} });
  await admin`create schema ${admin(schema)}`;

  const url = new URL(base);
  url.searchParams.set('search_path', schema);
  return {
    url: url.toString(),
    async drop() {
      await admin`drop schema ${admin(schema)} cascade`;
      await admin.end();
    },
  };
}
