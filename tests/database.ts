import { randomBytes } from 'node:crypto';
import pg from 'pg';

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error('Set TEST_DATABASE_URL to a PostgreSQL database that the tests may write to.');
export const testDatabaseUrl: string = url;

/** A new, empty database on the test cluster. */
export async function freshDatabase(): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `taskboard_tmp_${randomBytes(6).toString('hex')}`;
  await run(testDatabaseUrl, `CREATE DATABASE ${name}`);
  const fresh = new URL(testDatabaseUrl);
  fresh.pathname = `/${name}`;
  return { url: fresh.href, drop: () => run(testDatabaseUrl, `DROP DATABASE ${name} WITH (FORCE)`) };
}

async function run(databaseUrl: string, sql: string) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}
