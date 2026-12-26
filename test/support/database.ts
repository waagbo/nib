import { randomBytes } from "node:crypto";
import pg from "pg";

/** A database the tests may connect to, with a role that can create databases. */
export const adminUrl =
  process.env.TEST_DATABASE_URL ?? "postgres://taskboard:taskboard@127.0.0.1:5432/taskboard";

async function admin(sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

export function databaseUrl(name: string): string {
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  return url.toString();
}

export async function createDatabase(name = `taskboard_test_${randomBytes(6).toString("hex")}`) {
  await admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin(`CREATE DATABASE ${name}`);
  return {
    url: databaseUrl(name),
    drop: () => admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
  };
}
