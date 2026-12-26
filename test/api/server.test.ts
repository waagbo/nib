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

test("the server carries on when the database drops a connection in the middle of a change", async () => {
  const name = `drop-${randomUUID()}`;
  const url = new URL(databaseUrl);
  url.searchParams.set("application_name", name);
  const app = await startApp({ databaseUrl: url.href });
  const me = await signedUp(app);
  const board = (await me.post("/api/boards", { name: "Roadmap" })).body;
  const admin = new pg.Client({ connectionString: databaseUrl });
  await admin.connect();
  // Holding the board keeps the request waiting inside its transaction.
  await admin.query("begin");
  await admin.query("select 1 from boards where id = $1 for update", [board.id]);
  const change = me.patch(`/api/boards/${board.id}`, { name: "Plans" });
  const waiting = "select pid from pg_stat_activity where application_name = $1 and wait_event_type = 'Lock'";
  await expect.poll(async () => (await admin.query(waiting, [name])).rowCount).toBe(1);

  await admin.query(`select pg_terminate_backend(pid) from (${waiting}) as stuck`, [name]);

  expect((await change).status).toBe(500);
  await admin.query("rollback");
  await admin.end();
  expect((await me.patch(`/api/boards/${board.id}`, { name: "Plans" })).status).toBe(200);
});
