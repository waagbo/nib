import { randomBytes } from "node:crypto";
import pg from "pg";

/** The test database. The one in DATABASE_URL is never used. */
export function testDatabaseUrl() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Set TEST_DATABASE_URL to an empty PostgreSQL database for the tests.");
  if (url === process.env.DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL must not be the same database as DATABASE_URL.");
  }
  return url;
}

export async function runSql(url, sql, params) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await client.query(sql, params);
  } finally {
    await client.end();
  }
}

/** An empty schema of its own, so test files cannot see each other's rows. */
export async function createSchema(name = `test_${randomBytes(6).toString("hex")}`) {
  const base = testDatabaseUrl();
  await runSql(base, `DROP SCHEMA IF EXISTS ${name} CASCADE; CREATE SCHEMA ${name}`);
  const url = new URL(base);
  url.searchParams.set("options", `-c search_path=${name}`);
  return {
    url: url.toString(),
    drop: () => runSql(base, `DROP SCHEMA IF EXISTS ${name} CASCADE`),
  };
}
