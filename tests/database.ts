import { randomBytes } from 'node:crypto';
import pg from 'pg';

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error('Set TEST_DATABASE_URL to a PostgreSQL database that the tests may write to.');
export const testDatabaseUrl: string = url;

/** Runs one statement on a database, past the server, for what the API cannot do or show. */
export async function query(databaseUrl: string, sql: string, values: unknown[] = []) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return (await client.query(sql, values)).rows;
  } finally {
    await client.end();
  }
}

/** A new, empty database on the test cluster. */
export async function freshDatabase() {
  const name = `taskboard_tmp_${randomBytes(6).toString('hex')}`;
  const create = () => query(testDatabaseUrl, `CREATE DATABASE ${name}`);
  const drop = () => query(testDatabaseUrl, `DROP DATABASE ${name} WITH (FORCE)`);
  await create();
  const fresh = new URL(testDatabaseUrl);
  fresh.pathname = `/${name}`;
  return {
    url: fresh.href,
    drop,
    /** Loses everything in the database, under the feet of whoever is connected. */
    async recreate() {
      await drop();
      await create();
    },
  };
}
