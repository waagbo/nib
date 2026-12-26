import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { runSql } from "../support/database.mjs";
import { startTestApp, type TestApp } from "../support/app.js";
import { startProxy } from "../support/proxy.js";

let proxy: Awaited<ReturnType<typeof startProxy>>;
let t: TestApp;
beforeAll(async () => {
  proxy = await startProxy();
  t = await startTestApp({ wrapUrl: proxy.wrap });
});
afterEach(() => proxy.restore());
afterAll(async () => { await t?.close(); proxy?.close(); });

async function board() {
  const owner = await t.signedUp("Owner");
  const board = (await owner.post("/api/boards", { name: "Work" })).body;
  const list = (await owner.post(`/api/boards/${board.id}/lists`, { name: "A" })).body;
  const other = (await owner.post(`/api/boards/${board.id}/lists`, { name: "B" })).body;
  for (const title of ["one", "two"]) await owner.post(`/api/lists/${list.id}/cards`, { title });
  const read = async () => (await owner.get(`/api/boards/${board.id}`)).body;
  return { owner, board, list, other, read };
}

async function timed<T>(work: Promise<T>) {
  const start = Date.now();
  return { result: await work, ms: Date.now() - start };
}

describe.each(["cut", "freeze"] as const)("a database lost by %s", (how) => {
  test("answers 503 within 10 seconds, then recovers without a restart", async () => {
    const { owner, board: b } = await board();
    // Warm several connections, so that idle ones are lost too.
    await Promise.all([owner.get("/api/me"), owner.get("/api/me"), owner.get("/api/me")]);
    proxy[how]();
    const { result, ms } = await timed(Promise.all([
      owner.get(`/api/boards/${b.id}`),
      owner.post("/api/boards", { name: "lost" }),
      t.client().post("/api/login", { email: "a@example.com", password: "whatever-1" }),
      ...Array.from({ length: 20 }, () => owner.get("/api/me")),
    ]));
    expect([...new Set(result.map((r) => r.status))]).toEqual([503]);
    expect(result[0].body.error).toMatch(/database/i);
    expect(ms).toBeLessThan(10_000);
    proxy.restore();
    expect((await owner.get(`/api/boards/${b.id}`)).status).toBe(200);
  });
});

describe("a change that fails halfway leaves nothing half done", () => {
  test("a move cut off by a lost connection", async () => {
    const { owner, other, read } = await board();
    const before = await read();
    // The card has changed list by now, and the old list is not yet renumbered.
    proxy.dropAt("WITH ORDINALITY");
    const res = await owner.post(`/api/cards/${before.lists[0].cards[0].id}/move`, { listId: other.id, position: 0 });
    expect(res.status).toBe(503);
    proxy.restore();
    expect(await read()).toEqual(before);
  });

  test("a change whose server vanishes does not keep the board locked", async () => {
    const { owner, board: b, other, read } = await board();
    const before = await read();
    proxy.vanishAt("WITH ORDINALITY");
    const res = await owner.post(`/api/cards/${before.lists[0].cards[0].id}/move`, { listId: other.id, position: 0 });
    expect(res.status).toBe(503);
    await expect
      .poll(async () => (await owner.patch(`/api/boards/${b.id}`, { name: "after" })).status, { timeout: 12_000 })
      .toBe(200);
    expect((await read()).lists).toEqual(before.lists);
  });

  test("a board whose membership cannot be written", async () => {
    const { owner } = await board();
    await runSql(t.databaseUrl, `
      CREATE FUNCTION fail() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''boom''; END';
      CREATE TRIGGER fail BEFORE INSERT ON board_members FOR EACH ROW EXECUTE FUNCTION fail()`);
    try {
      const res = await owner.post("/api/boards", { name: "half" });
      expect(res.status).toBe(500);
      expect(res.body.error).not.toContain("boom");
    } finally {
      await runSql(t.databaseUrl, "DROP TRIGGER fail ON board_members; DROP FUNCTION fail()");
    }
    const names = await runSql(t.databaseUrl, "SELECT name FROM boards");
    expect(names.rows.map((r: any) => r.name)).not.toContain("half");
  });

  test("a change that waits too long for another answers 503", async () => {
    const { owner, board: b } = await board();
    const pg = (await import("pg")).default;
    const holder = new pg.Client({ connectionString: t.databaseUrl });
    await holder.connect();
    try {
      await holder.query("BEGIN");
      await holder.query("SELECT 1 FROM boards WHERE id = $1 FOR UPDATE", [b.id]);
      const { result, ms } = await timed(owner.patch(`/api/boards/${b.id}`, { name: "late" }));
      expect(result.status).toBe(503);
      expect(ms).toBeLessThan(10_000);
    } finally {
      await holder.end();
    }
    expect((await owner.get(`/api/boards/${b.id}`)).body.name).toBe("Work");
  });
});
