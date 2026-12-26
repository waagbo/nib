import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect, test } from "vitest";
import { databaseUrl, signedUp, startApp } from "./client.js";

test("the server carries on when the database drops its connections", async () => {
  const name = `drop-${randomUUID()}`;
  const url = new URL(databaseUrl);
  url.searchParams.set("application_name", name);
  const app = await startApp({ databaseUrl: url.href });
  const me = await signedUp(app);
  const admin = new pg.Client({ connectionString: databaseUrl });
  await admin.connect();

  await admin.query("select pg_terminate_backend(pid) from pg_stat_activity where application_name = $1", [name]);
  await admin.end();
  await new Promise((resolve) => setTimeout(resolve, 200));

  expect((await me.get("/api/me")).status).toBe(200);
});
