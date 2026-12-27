import { randomBytes } from 'node:crypto';
import pg from 'pg';

/** A database of its own for one test file or worker, so tests never touch the main one. */
export async function createTestDatabase() {
  const adminUrl = process.env.DATABASE_URL;
  if (!adminUrl) throw new Error('DATABASE_URL is not set');
  const name = `taskboard_test_${randomBytes(6).toString('hex')}`;
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;

  const run = async (connectionString: string, sql: string) => {
    const client = new pg.Client({ connectionString });
    await client.connect();
    try {
      return await client.query(sql);
    } finally {
      await client.end();
    }
  };
  await run(adminUrl, `CREATE DATABASE ${name}`);
  return {
    url: url.toString(),
    /** Only for arranging faults (triggers, locks), never for checking results. */
    sql: (statement: string) => run(url.toString(), statement),
    /** A connection that stays open, to hold a lock while requests queue behind it. */
    async session() {
      const client = new pg.Client({ connectionString: url.toString() });
      await client.connect();
      return client;
    },
    drop: () => run(adminUrl, `DROP DATABASE ${name} WITH (FORCE)`),
  };
}
