import { randomBytes } from 'node:crypto';
import pg from 'pg';

/**
 * Makes an empty schema for one test run, so that tests never touch other data.
 * The returned URL makes each connection use only that schema.
 */
export async function createTestSchema() {
  const baseUrl = process.env.DATABASE_URL;
  if (!baseUrl) throw new Error('DATABASE_URL is not set');
  const name = `test_${randomBytes(8).toString('hex')}`;
  await runSql(baseUrl, `CREATE SCHEMA ${name}`);
  const url = new URL(baseUrl);
  url.searchParams.set('options', `-c search_path=${name}`);
  return {
    name,
    url: url.toString(),
    drop: () => runSql(baseUrl, `DROP SCHEMA ${name} CASCADE`),
  };
}

async function runSql(connectionString: string, sql: string) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}
