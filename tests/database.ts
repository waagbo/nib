import pg from "pg";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

/** The database pg would really connect to, which a URL need not spell out. */
const databaseName = (url: string) => new pg.Client({ connectionString: url }).database!;

/** The database the tests own. It is emptied on every run, so it must never be the app's. */
function testDatabaseUrl(): URL {
  const { DATABASE_URL, TEST_DATABASE_URL } = process.env;
  if (TEST_DATABASE_URL) return new URL(TEST_DATABASE_URL);
  if (!DATABASE_URL) throw new Error("Set DATABASE_URL or TEST_DATABASE_URL to run the tests");
  const url = new URL(DATABASE_URL);
  url.pathname = `/${encodeURIComponent(`${databaseName(DATABASE_URL)}_test`)}`;
  return url;
}

export default async function setup(project: TestProject) {
  const url = testDatabaseUrl();
  const name = databaseName(url.href);
  const appUrl = process.env.DATABASE_URL;
  if (appUrl && databaseName(appUrl) === name) {
    throw new Error("TEST_DATABASE_URL must name a different database from DATABASE_URL");
  }

  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const admin = new pg.Client({ connectionString: adminUrl.href });
  await admin.connect();
  const quoted = pg.escapeIdentifier(name);
  await admin.query(`DROP DATABASE IF EXISTS ${quoted} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${quoted}`);
  await admin.end();

  project.provide("databaseUrl", url.href);
}
