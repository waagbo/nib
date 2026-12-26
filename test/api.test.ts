// Runs the built server against a real database: npm run build, then
// TEST_DATABASE_URL=postgres://... npm test
// The tables are created in that database and test users are left behind, so use a scratch one.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";

const DATABASE_URL = process.env.TEST_DATABASE_URL;

describe("API", { skip: !DATABASE_URL && "TEST_DATABASE_URL is not set" }, () => {
  let server: ChildProcess;
  let base: string;

  before(async () => {
    server = spawn(process.execPath, ["dist/server/server/index.js"], {
      env: { ...process.env, DATABASE_URL, PORT: "0" },
      stdio: ["ignore", "pipe", "inherit"],
    });
    base = await new Promise((resolve, reject) => {
      server.on("exit", (code) => reject(new Error(`the server exited with ${code}`)));
      server.stdout!.on("data", (chunk) => {
        const found = /http:\/\/localhost:\d+/.exec(String(chunk));
        if (found) resolve(found[0]);
      });
    });
  });
  after(() => void server?.kill());

  /** A visitor with their own cookie. */
  function client() {
    let cookie = "";
    return async (method: string, path: string, body?: unknown) => {
      const res = await fetch(base + path, {
        method,
        headers: { cookie, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: typeof body === "string" ? body : JSON.stringify(body),
      });
      cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
      const text = await res.text();
      return { status: res.status, body: text && res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text };
    };
  }

  async function signUp(name = "Ann") {
    const call = client();
    const email = `${randomUUID()}@example.com`;
    const res = await call("POST", "/api/signup", { name, email, password: "correct horse" });
    assert.equal(res.status, 201);
    return { call, email, user: res.body };
  }

  async function newBoard() {
    const owner = await signUp();
    const board = (await owner.call("POST", "/api/boards", { name: "Work" })).body;
    const list = async (name: string) => (await owner.call("POST", `/api/boards/${board.id}/lists`, { name })).body;
    const card = async (listId: number, title: string) =>
      (await owner.call("POST", `/api/lists/${listId}/cards`, { title })).body;
    const read = async () => (await owner.call("GET", `/api/boards/${board.id}`)).body;
    /** Titles by list name, checking that positions run 0, 1, 2, ... */
    const layout = async () => {
      const { lists } = await read();
      lists.forEach((l: any, i: number) => assert.equal(l.position, i));
      return Object.fromEntries(
        lists.map((l: any) => {
          l.cards.forEach((c: any, i: number) => assert.equal(c.position, i));
          return [l.name, l.cards.map((c: any) => c.title).join("")];
        }),
      );
    };
    return { ...owner, board, list, card, read, layout };
  }

  test("sign up, log out and log in", async () => {
    const { call, email, user } = await signUp();
    assert.deepEqual(Object.keys(user).sort(), ["email", "id", "name"]);
    assert.deepEqual((await call("GET", "/api/me")).body, user);
    assert.equal((await call("POST", "/api/logout")).status, 204);
    assert.equal((await call("GET", "/api/me")).status, 401);
    const wrong = await call("POST", "/api/login", { email, password: "nope nope" });
    assert.deepEqual(wrong, { status: 401, body: { error: "wrong email or password" } });
    const login = await call("POST", "/api/login", { email: email.toUpperCase(), password: "correct horse" });
    assert.deepEqual(login, { status: 200, body: user });
    assert.equal((await call("GET", "/api/me")).status, 200);
  });

  test("bad requests answer with a status and an error", async () => {
    const { call, email } = await signUp();
    const check = async (status: number, method: string, path: string, body?: unknown) => {
      const res = await call(method, path, body);
      assert.equal(res.status, status, `${method} ${path} ${JSON.stringify(body)}`);
      assert.equal(typeof res.body.error, "string");
    };
    await check(409, "POST", "/api/signup", { name: "B", email, password: "correct horse" });
    await check(400, "POST", "/api/signup", { name: "B", email: "b@example.com", password: "short" });
    await check(400, "POST", "/api/boards", { name: "  " });
    await check(400, "POST", "/api/boards", { name: "a\0b" });
    await check(400, "POST", "/api/boards", "{nonsense");
    await check(404, "GET", "/api/boards/99999999999");
    await check(404, "GET", "/api/boards/abc");
    await check(404, "GET", "/api/nothing");
  });

  test("only members can see or change a board", async () => {
    const { board, list, card, layout } = await newBoard();
    const todo = await list("todo");
    const a = await card(todo.id, "a");
    const outsider = await signUp("Eve");
    const own = (await outsider.call("POST", "/api/boards", { name: "Mine" })).body;
    const ownList = (await outsider.call("POST", `/api/boards/${own.id}/lists`, { name: "x" })).body;
    const attempts: [string, string, unknown?][] = [
      ["GET", `/api/boards/${board.id}`],
      ["PATCH", `/api/boards/${board.id}`, { name: "x" }],
      ["DELETE", `/api/boards/${board.id}`],
      ["POST", `/api/boards/${board.id}/members`, { email: outsider.email }],
      ["DELETE", `/api/boards/${board.id}/members/${board.ownerId}`],
      ["POST", `/api/boards/${board.id}/lists`, { name: "x" }],
      ["PATCH", `/api/lists/${todo.id}`, { name: "x" }],
      ["DELETE", `/api/lists/${todo.id}`],
      ["POST", `/api/lists/${todo.id}/cards`, { title: "x" }],
      ["PATCH", `/api/cards/${a.id}`, { title: "x" }],
      ["POST", `/api/cards/${a.id}/move`, { listId: ownList.id, position: 0 }],
      ["DELETE", `/api/cards/${a.id}`],
    ];
    for (const [method, path, body] of attempts) {
      assert.equal((await outsider.call(method, path, body)).status, 404, `${method} ${path}`);
      assert.equal((await client()(method, path, body)).status, 401, `${method} ${path} logged out`);
    }
    assert.deepEqual(await layout(), { todo: "a" });
    assert.deepEqual((await outsider.call("GET", "/api/boards")).body, [own]);
  });

  test("members, the owner and assignees", async () => {
    const { call, board, list, card, read } = await newBoard();
    const bo = await signUp("Bo");
    const cy = await signUp("Cy");
    const members = `/api/boards/${board.id}/members`;
    assert.deepEqual(await call("POST", members, { email: bo.email }), { status: 201, body: bo.user });
    assert.equal((await call("POST", members, { email: bo.email })).status, 409);
    assert.equal((await call("POST", members, { email: "nobody@example.com" })).status, 404);
    assert.equal((await bo.call("POST", members, { email: cy.email })).status, 201);
    assert.equal((await bo.call("DELETE", `/api/boards/${board.id}`)).status, 403);
    assert.equal((await bo.call("DELETE", `${members}/${cy.user.id}`)).status, 403);
    assert.equal((await bo.call("DELETE", `${members}/${board.ownerId}`)).status, 400);

    const todo = await list("todo");
    const a = await card(todo.id, "a");
    assert.equal((await call("PATCH", `/api/cards/${a.id}`, { assigneeId: bo.user.id })).body.assigneeId, bo.user.id);
    const stranger = await signUp();
    assert.equal((await call("PATCH", `/api/cards/${a.id}`, { assigneeId: stranger.user.id })).status, 400);

    assert.equal((await call("DELETE", `${members}/${bo.user.id}`)).status, 204);
    assert.equal((await read()).lists[0].cards[0].assigneeId, null);
    assert.equal((await bo.call("GET", `/api/boards/${board.id}`)).status, 404);
    assert.equal((await cy.call("DELETE", `${members}/${cy.user.id}`)).status, 204);
    assert.equal((await call("DELETE", `/api/boards/${board.id}`)).status, 204);
    assert.equal((await call("GET", `/api/boards/${board.id}`)).status, 404);
  });

  test("card fields", async () => {
    const { call, list, card } = await newBoard();
    const todo = await list("todo");
    const a = await card(todo.id, "a");
    assert.deepEqual(a, {
      id: a.id, listId: todo.id, title: "a", description: "", dueDate: null, assigneeId: null, position: 0,
    });
    const full = await call("POST", `/api/lists/${todo.id}/cards`, { title: "b", description: "d", dueDate: "2028-02-29" });
    assert.equal(full.status, 201);
    assert.equal(full.body.dueDate, "2028-02-29");
    for (const dueDate of ["2027-02-29", "2027-13-01", "tomorrow", 5]) {
      assert.equal((await call("PATCH", `/api/cards/${a.id}`, { dueDate })).status, 400, String(dueDate));
    }
    const changed = await call("PATCH", `/api/cards/${full.body.id}`, { dueDate: null });
    assert.deepEqual(changed.body, { ...full.body, dueDate: null });
  });

  test("moving and deleting keeps the order", async () => {
    const { call, board, list, card, layout } = await newBoard();
    const x = await list("x");
    const y = await list("y");
    const [a, , c] = [await card(x.id, "a"), await card(x.id, "b"), await card(x.id, "c")];
    const move = (id: number, listId: number, position: number) =>
      call("POST", `/api/cards/${id}/move`, { listId, position });

    assert.equal((await move(a.id, x.id, 2)).body.position, 2);
    assert.deepEqual(await layout(), { x: "bca", y: "" });
    await move(a.id, x.id, 0);
    assert.deepEqual(await layout(), { x: "abc", y: "" });
    assert.equal((await move(c.id, y.id, 99)).body.position, 0);
    await move(a.id, y.id, 0);
    assert.deepEqual(await layout(), { x: "b", y: "ac" });
    assert.equal((await move(a.id, y.id, -1)).status, 400);
    const other = await newBoard();
    assert.equal((await move(a.id, (await other.list("z")).id, 0)).status, 400);
    await call("DELETE", `/api/cards/${a.id}`);
    assert.deepEqual(await layout(), { x: "b", y: "c" });

    const z = await list("z");
    assert.equal(z.position, 2);
    assert.equal((await call("PATCH", `/api/lists/${z.id}`, { position: 0 })).body.position, 0);
    assert.deepEqual(Object.keys(await layout()), ["z", "x", "y"]);
    assert.equal((await call("DELETE", `/api/lists/${x.id}`)).status, 204);
    assert.deepEqual(await layout(), { z: "", y: "c" });
    assert.equal((await call("GET", `/api/boards/${board.id}`)).status, 200);
  });

  test("changes made at the same time leave no gaps or duplicates", async () => {
    const { call, list, card, layout } = await newBoard();
    const x = await list("x");
    const y = await list("y");
    const cards = await Promise.all([..."abcdefgh"].map((t) => card(x.id, t)));
    await layout();
    const results = await Promise.all(
      cards.map((c, i) => call("POST", `/api/cards/${c.id}/move`, { listId: (i % 2 ? x : y).id, position: i % 3 })),
    );
    assert.ok(results.every((r) => r.status === 200));
    const after = await layout();
    assert.equal([...after.x, ...after.y].sort().join(""), "abcdefgh");
  });

  test("the server also delivers the user interface", async () => {
    for (const path of ["/", "/boards/1/cards/2"]) {
      const res = await client()("GET", path);
      assert.equal(res.status, 200);
      assert.match(res.body, /<div id="root">/);
    }
  });
});
