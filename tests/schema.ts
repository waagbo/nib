import pg from 'pg';

/**
 * Gives the tests an empty schema of their own, so nothing else in the database is touched.
 * Answers with the address that makes the server use it.
 */
export async function emptySchema(name: string) {
  const base = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!base) throw new Error('Set TEST_DATABASE_URL or DATABASE_URL to run the tests');
  const run = async (sql: string) => {
    const client = new pg.Client({ connectionString: base });
    await client.connect();
    try {
      await client.query(sql);
    } finally {
      await client.end();
    }
  };
  const drop = () => run(`DROP SCHEMA IF EXISTS ${name} CASCADE`);
  await drop();
  await run(`CREATE SCHEMA ${name}`);
  const url = new URL(base);
  url.searchParams.set('options', `-c search_path=${name}`);
  return { url: url.href, drop };
}
