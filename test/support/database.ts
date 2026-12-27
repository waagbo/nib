import { randomBytes } from "node:crypto";
import pg from "pg";
import { adminUrl } from "./database-url.mjs";
import { dropDatabase } from "./drop-database.mjs";

async function admin(run: (client: pg.Client) => Promise<unknown>): Promise<void> {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await run(client);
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
  await admin((client) => dropDatabase(client, name));
  await admin((client) => client.query(`CREATE DATABASE ${name}`));
  return {
    url: databaseUrl(name),
    drop: () => admin((client) => dropDatabase(client, name)),
  };
}
