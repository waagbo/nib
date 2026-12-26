import { randomBytes } from 'node:crypto';
import pg from 'pg';

const baseUrl =
  process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? 'postgres://localhost:5432/postgres';

/** The address that works in that schema. */
export function schemaUrl(name: string) {
  const url = new URL(baseUrl);
  url.searchParams.set('options', `-c search_path=${name}`);
  return url.toString();
}

/** A schema of its own, so that tests leave the rest of the database alone. */
export async function createTestSchema(name = `test_${randomBytes(6).toString('hex')}`) {
  await run(`DROP SCHEMA IF EXISTS ${name} CASCADE`);
  await run(`CREATE SCHEMA ${name}`);
  const url = schemaUrl(name);
  return {
    url,
    query: async (sql: string, values: unknown[] = []) => run(sql, values, url),
    drop: async () => {
      await run(`DROP SCHEMA ${name} CASCADE`);
    },
  };
}

async function run(sql: string, values: unknown[] = [], url = baseUrl) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(sql, values)).rows;
  } finally {
    await client.end();
  }
}
