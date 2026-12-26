import pg from 'pg';

/**
 * The address of a database for one kind of test, next to the one in
 * DATABASE_URL. Its name ends in the suffix, so tests never empty the real one.
 */
export function testDatabaseUrl(suffix: 'test' | 'e2e'): string {
  const url = new URL(process.env.DATABASE_URL ?? 'postgres://taskboard:taskboard@localhost:5432/taskboard');
  url.pathname = `${url.pathname}_${suffix}`;
  return url.toString();
}

/** Creates the database, or replaces the one left by the last run. */
export async function freshDatabase(connectionString: string) {
  const url = new URL(connectionString);
  const name = decodeURIComponent(url.pathname.slice(1));
  if (!/_(test|e2e)$/.test(name)) throw new Error(`Refusing to drop ${name}`);
  url.pathname = '/postgres';
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    const quoted = client.escapeIdentifier(name);
    await client.query(`DROP DATABASE IF EXISTS ${quoted} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${quoted}`);
  } finally {
    await client.end();
  }
}
