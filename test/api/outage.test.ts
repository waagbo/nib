import pg from "pg";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createClient, logIn, signUp, startApp, waitUntilReady, type Client } from "../support/app.js";
import { createBoard, invite, readLayout } from "../support/board.js";
import { createDatabase } from "../support/database.js";
import type { BoardDetails } from "../../src/shared/types.js";
import { startProxy } from "../support/proxy.js";

const timeoutMs = 500;
const unavailable = { status: 503, body: { error: "The database is not available. Try again shortly." } };

let database: Awaited<ReturnType<typeof createDatabase>>;
let proxy: Awaited<ReturnType<typeof startProxy>>;
let server: Awaited<ReturnType<typeof startApp>>;

beforeEach(async () => {
  database = await createDatabase();
  proxy = await startProxy(database.url);
});

afterEach(async () => {
  await server.close();
  await proxy.close();
  await database.drop();
});

async function start() {
  server = await startApp({ databaseUrl: proxy.url, dbTimeoutMs: timeoutMs });
  await waitUntilReady(server.client());
}

/** A logged-in user with one board, on a healthy server. */
async function setUp() {
  await start();
  const client = server.client();
  await signUp(client);
  const board = await createBoard(client, { "To do": ["a", "b"], Done: ["c"] });
  return { client, board };
}

const layout = { "To do": ["a", "b"], Done: ["c"] };
type Board = Awaited<ReturnType<typeof createBoard>>;

/** The first request after a failure may still meet a dead connection. */
async function works(client: Client) {
  await vi.waitFor(async () => expect((await client.get("/api/boards")).status).toBe(200), {
    timeout: 5000,
    interval: 100,
  });
}

describe("a database that is down at start", () => {
  test("the server starts, answers 503, and works once the database is reachable", async () => {
    await proxy.down();
    server = await startApp({ databaseUrl: proxy.url, dbTimeoutMs: timeoutMs });
    const client = server.client();

    expect(await client.get("/api/me")).toMatchObject(unavailable);
    expect(await client.post("/api/signup", { name: "A", email: "a@b.c", password: "12345678" })).toMatchObject(
      unavailable,
    );

    await proxy.up();
    await waitUntilReady(client);
    await signUp(client);
    expect((await client.post("/api/boards", { name: "Project" })).status).toBe(201);
  });

  test("the same holds for a database that does not answer", async () => {
    proxy.stall();
    server = await startApp({ databaseUrl: proxy.url, dbTimeoutMs: timeoutMs });

    expect(await server.client().get("/api/me")).toMatchObject(unavailable);

    proxy.resume();
    await waitUntilReady(server.client());
    await signUp(server.client());
  });
});

test("a second start changes nothing", async () => {
  const { client, board } = await setUp();
  await server.close();

  await start();
  const again = server.client();
  const response = await again.request("GET", `/api/boards/${board.id}`, undefined, { cookie: client.cookie() });

  expect(response.status).toBe(200);
  expect(response.body.lists.map((list: { name: string }) => list.name)).toEqual(["To do", "Done"]);
});

test("two servers that start at once both become ready", async () => {
  server = await startApp({ databaseUrl: proxy.url });
  const second = await startApp({ databaseUrl: proxy.url });
  await Promise.all([waitUntilReady(server.client()), waitUntilReady(second.client())]);
  await signUp(second.client());
  await second.close();
});

describe.each(["cut", "stall"] as const)("a database connection that fails by %s during a request", (action) => {
  test("sign-up: 503, no half-made user, and it works on the next try", async () => {
    await start();
    const body = { name: "Ada", email: "ada@example.com", password: "12345678" };
    proxy.on("INSERT INTO sessions", action); // the user is inserted by now

    expect(await server.client().post("/api/signup", body)).toMatchObject(unavailable);

    expect(proxy.sprung()).toBe(true);
    await vi.waitFor(async () => expect((await server.client().post("/api/signup", body)).status).toBe(201), {
      timeout: 5000,
      interval: 200,
    });
  });

  test("new board: 503 and no board without its member", async () => {
    const { client } = await setUp();
    proxy.on("INSERT INTO board_members", action);

    expect(await client.post("/api/boards", { name: "Half" })).toMatchObject(unavailable);
    expect(proxy.sprung()).toBe(true);

    await works(client);
    expect((await client.get("/api/boards")).body).toHaveLength(1);
  });

  test("move: 503, the cards stay as they were, and it works on the next try", async () => {
    const { client, board } = await setUp();
    // The gap in the old list is closed by now.
    proxy.on("UPDATE cards SET list_id", action);
    const move = () => client.post(`/api/cards/${board.cardIds.a}/move`, { listId: board.listIds.Done, position: 0 });

    const failed = await move();
    expect(failed).toMatchObject(unavailable);
    expect(failed.body).not.toHaveProperty("maybeSaved");

    expect(proxy.sprung()).toBe(true);
    await works(client);
    expect(await readLayout(client, board.id)).toEqual(layout);
    // The board's lock must be free again.
    await vi.waitFor(async () => expect((await move()).status).toBe(200), { timeout: 5000, interval: 200 });
    expect(await readLayout(client, board.id)).toEqual({ "To do": ["b"], Done: ["a", "c"] });
  });

  test("reading a board and creating a card: 503, and it works afterwards", async () => {
    const { client, board } = await setUp();

    proxy.on("FROM cards", action);
    expect(await client.get(`/api/boards/${board.id}`)).toMatchObject(unavailable);
    expect(proxy.sprung()).toBe(true);
    await works(client);

    proxy.on("INSERT INTO cards", action);
    expect(await client.post(`/api/lists/${board.listIds.Done}/cards`, { title: "d" })).toMatchObject(unavailable);
    expect(proxy.sprung()).toBe(true);
    await works(client);
    expect(await readLayout(client, board.id)).toEqual(layout);
  });
});

test("a database that goes away and comes back needs no restart", async () => {
  const { client, board } = await setUp();

  await proxy.down();
  expect(await client.get(`/api/boards/${board.id}`)).toMatchObject(unavailable);
  await proxy.up();

  await works(client);
  expect(await readLayout(client, board.id)).toEqual(layout);
});

test("a database that stops answering gives 503 within the time limit", async () => {
  const { client, board } = await setUp();
  proxy.stall();

  const started = Date.now();
  expect(await client.get(`/api/boards/${board.id}`)).toMatchObject(unavailable);
  expect(Date.now() - started).toBeLessThan(timeoutMs + 1500);

  proxy.resume();
  await works(client);
});

test("a board that another transaction holds locked gives 503, and works once released", async () => {
  const { client, board } = await setUp();
  const holder = new pg.Client({ connectionString: database.url });
  await holder.connect();
  await holder.query("BEGIN");
  await holder.query("SELECT * FROM boards FOR UPDATE");

  expect(await client.post(`/api/boards/${board.id}/lists`, { name: "x" })).toMatchObject(unavailable);

  await holder.end();
  expect((await client.post(`/api/boards/${board.id}/lists`, { name: "x" })).status).toBe(201);
});

const unconfirmed = {
  status: 503,
  body: { error: "The database did not confirm the change.", maybeSaved: true },
};

describe.each([
  ["cut before COMMIT arrives", "cut", { "To do": ["a", "b"], Done: ["c"] }],
  ["cut after COMMIT, so that the reply is lost", "lose-reply", { "To do": ["b"], Done: ["a", "c"] }],
] as const)("a connection %s", (_case, action, saved) => {
  test("answers 503 and says that the change may have been saved", async () => {
    const { client, board } = await setUp();
    proxy.on("COMMIT", action, { after: "UPDATE cards SET list_id" });

    const response = await client.post(`/api/cards/${board.cardIds.a}/move`, {
      listId: board.listIds.Done,
      position: 0,
    });

    expect(response).toMatchObject(unconfirmed);
    expect(proxy.sprung()).toBe(true);
    await works(client);
    expect(await readLayout(client, board.id)).toEqual(saved);
  });
});

test("a failure while only reading does not say that anything may have been saved", async () => {
  const { client } = await setUp();
  proxy.on("COMMIT", "cut"); // of the session lookup

  const response = await client.get("/api/boards");

  expect(response).toMatchObject(unavailable);
  expect(response.body).not.toHaveProperty("maybeSaved");
});

test("a board is read as one snapshot, so a card moved meanwhile cannot vanish from it", async () => {
  const { client, board } = await setUp();
  const other = await startApp({ databaseUrl: database.url });
  await waitUntilReady(other.client());
  const second = createClient(other.base);
  const as = { cookie: client.cookie() };
  proxy.on("FROM cards", "hold"); // the lists have been read by now

  const reading = client.get(`/api/boards/${board.id}`);
  await vi.waitFor(() => expect(proxy.sprung()).toBe(true));
  const list = await second.request("POST", `/api/boards/${board.id}/lists`, { name: "New" }, as);
  const move = { listId: list.body.id, position: 0 };
  expect((await second.request("POST", `/api/cards/${board.cardIds.a}/move`, move, as)).status).toBe(200);
  proxy.release();

  const titles = (await reading).body.lists.map((l: { cards: { title: string }[] }) => l.cards.map((c) => c.title));
  expect(titles).toEqual([["a", "b"], ["c"]]);
  await other.close();
});

test("a database that only reads gives 503, and works once it writes again", async () => {
  const { client } = await setUp();
  const admin = new pg.Client({ connectionString: database.url });
  await admin.connect();
  const name = new URL(database.url).pathname.slice(1);
  const readOnly = async (value: "on" | "off") => {
    await admin.query(`ALTER DATABASE ${name} SET default_transaction_read_only = ${value}`);
    proxy.cut(); // Only new connections take the setting.
  };

  await readOnly("on");
  await vi.waitFor(async () => {
    const response = await client.post("/api/boards", { name: "Refused" });
    expect(response).toMatchObject(unavailable);
    expect(response.body).not.toHaveProperty("maybeSaved");
  });
  // Once more, on a connection that surely has the setting.
  expect(await client.post("/api/boards", { name: "Refused" })).toMatchObject(unavailable);

  await readOnly("off");
  await admin.end();
  await works(client);
  expect((await client.get("/api/boards")).body).toHaveLength(1);
});

describe("login and logout when the database fails", () => {
  /** A user's email and their client, on a server that pauses after one wrong password. */
  async function withUser() {
    server = await startApp({ databaseUrl: proxy.url, dbTimeoutMs: timeoutMs, loginAttempts: 1 });
    await waitUntilReady(server.client());
    const client = server.client();
    const { email } = await signUp(client);
    return { client, email };
  }

  test.each(["down", "stall"] as const)("login: 503 while it is %s, and nothing is counted", async (fault) => {
    const { email } = await withUser();
    if (fault === "down") await proxy.down();
    else proxy.stall();

    expect(await logIn(server.client(), email, "wrong")).toMatchObject(unavailable);
    expect(await logIn(server.client(), email)).toMatchObject(unavailable);

    if (fault === "down") await proxy.up();
    else proxy.resume();
    await vi.waitFor(async () => expect((await logIn(server.client(), email)).status).toBe(200), { timeout: 5000, interval: 100 });
  });

  test("login whose session is not confirmed: 503 without a cookie or a doubt, and a retry works", async () => {
    const { email } = await withUser();
    proxy.on("COMMIT", "lose-reply", { after: "INSERT INTO sessions" });

    const response = await logIn(server.client(), email);

    expect(response).toMatchObject(unavailable);
    expect(response.body).not.toHaveProperty("maybeSaved");
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(proxy.sprung()).toBe(true);
    await vi.waitFor(async () => expect((await logIn(server.client(), email)).status).toBe(200), { timeout: 5000, interval: 100 });
  });

  test("logout: 503 while it is down, and the session stays until a later logout", async () => {
    const { client } = await withUser();
    await proxy.down();

    const response = await client.post("/api/logout");
    expect(response).toMatchObject(unavailable);
    expect(response.headers.getSetCookie()).toEqual([]);

    await proxy.up();
    await works(client);
    expect((await client.post("/api/logout")).status).toBe(204);
    expect((await client.get("/api/me")).status).toBe(401);
  });

  test("logout that is not confirmed says so, and a retry answers 204", async () => {
    const { client } = await withUser();
    const cookie = client.cookie();
    proxy.on("COMMIT", "lose-reply", { after: "DELETE FROM sessions" });

    const response = await client.post("/api/logout");
    expect(response).toMatchObject(unconfirmed);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(proxy.sprung()).toBe(true);

    await vi.waitFor(async () => expect((await client.post("/api/logout")).status).toBe(204), {
      timeout: 5000,
      interval: 100,
    });
    expect((await server.client().request("GET", "/api/me", undefined, { cookie })).status).toBe(401);
  });

  test("an unconfirmed renewal of the session does not say that anything may have been saved", async () => {
    const { client } = await withUser();
    proxy.on("COMMIT", "lose-reply", { after: "UPDATE sessions" });

    const response = await client.post("/api/boards", { name: "Not made" });

    expect(response).toMatchObject(unavailable);
    expect(response.body).not.toHaveProperty("maybeSaved");
    await works(client);
    expect((await client.get("/api/boards")).body).toEqual([]);
  });
});

test("a list reorder or delete that loses the database is not half done, and a lost reply may have been saved", async () => {
  const { client, board } = await setUp();
  const list = `/api/lists/${board.listIds["To do"]}`;

  // After the other lists have made room.
  proxy.on("set position", "cut", { after: "set position" });
  expect(await client.request("PATCH", list, { position: 1 })).toMatchObject(unavailable);
  expect(proxy.sprung()).toBe(true);
  await works(client);
  expect(Object.entries(await readLayout(client, board.id))).toEqual(Object.entries(layout));

  proxy.on("commit", "lose-reply", { after: "delete from lists" });
  expect(await client.request("DELETE", list)).toMatchObject({ status: 503, body: { maybeSaved: true } });
  await works(client);
  expect(await readLayout(client, board.id)).toEqual({ Done: ["c"] });

  proxy.on("commit", "lose-reply", { after: "delete from boards" });
  expect(await client.request("DELETE", `/api/boards/${board.id}`)).toMatchObject({
    status: 503,
    body: { maybeSaved: true },
  });
  await works(client);
  expect((await client.get(`/api/boards/${board.id}`)).status).toBe(404);
});

/** Changes of one thing that lose the database, before and after it saves. */
describe.each([
  {
    what: "a board rename",
    method: "PATCH",
    path: (board: Board) => `/api/boards/${board.id}`,
    body: { name: "Renamed" },
    statement: "update boards",
    read: (body: BoardDetails) => body.name,
    before: "Project",
    after: "Renamed",
  },
  {
    what: "a list rename",
    method: "PATCH",
    path: (board: Board) => `/api/lists/${board.listIds["To do"]}`,
    body: { name: "Renamed" },
    statement: "update lists",
    read: (body: BoardDetails) => body.lists[0]!.name,
    before: "To do",
    after: "Renamed",
  },
  {
    what: "a board delete",
    method: "DELETE",
    path: (board: Board) => `/api/boards/${board.id}`,
    body: undefined,
    statement: "delete from boards",
    read: (body: BoardDetails) => body.name,
    before: "Project",
    after: undefined,
  },
  {
    what: "a card edit",
    method: "PATCH",
    path: (board: Board) => `/api/cards/${board.cardIds.a}`,
    body: { title: "Renamed", description: "new" },
    statement: "update cards",
    read: (body: BoardDetails) => body.lists[0]!.cards.map((card) => card.title).join(),
    before: "a,b",
    after: "Renamed,b",
  },
  {
    what: "a card delete",
    method: "DELETE",
    path: (board: Board) => `/api/cards/${board.cardIds.a}`,
    body: undefined,
    // After the card is gone and before the others close the gap.
    statement: "update cards set position",
    read: (body: BoardDetails) => body.lists[0]!.cards.map((card) => `${card.title}${card.position}`).join(),
    before: "a0,b1",
    after: "b0",
  },
])("$what that loses the database", ({ method, path, body, statement, read, before, after }) => {
  const now = async (client: Client, board: Board) => {
    const response = await client.get(`/api/boards/${board.id}`);
    return response.status === 404 ? undefined : read(response.body);
  };

  test.each(["cut", "stall"] as const)("by %s: 503, nothing changed, and it works again", async (fault) => {
    const { client, board } = await setUp();
    proxy.on(statement, fault);

    const response = await client.request(method, path(board), body);

    expect(response).toMatchObject(unavailable);
    expect(response.body).not.toHaveProperty("maybeSaved");
    expect(proxy.sprung()).toBe(true);
    await works(client);
    expect(await now(client, board)).toBe(before);
    await vi.waitFor(async () => expect((await client.request(method, path(board), body)).status).toBeLessThan(300), {
      timeout: 5000,
      interval: 200,
    });
    expect(await now(client, board)).toBe(after);
  });

  test("down: 503, and nothing changed once it is back", async () => {
    const { client, board } = await setUp();
    await proxy.down();

    expect(await client.request(method, path(board), body)).toMatchObject(unavailable);

    await proxy.up();
    await works(client);
    expect(await now(client, board)).toBe(before);
  });

  test("with the reply to its commit lost: 503 that says it may have been saved", async () => {
    const { client, board } = await setUp();
    proxy.on("commit", "lose-reply", { after: statement });

    const response = await client.request(method, path(board), body);

    expect(response).toMatchObject({ status: 503, body: { maybeSaved: true } });
    await works(client);
    expect(await now(client, board)).toBe(after);
  });
});

/** Membership changes that lose the database, before and after they save. */
describe.each([
  {
    what: "an invite",
    statement: "insert into board_members",
    before: "Ada",
    after: "Ada,Grace",
    invited: false,
    request: (boardId: number, _userId: number) => ["POST", `/api/boards/${boardId}/members`, { email: "grace@example.com" }],
  },
  {
    what: "a removal",
    // After the member is gone and before their cards are unassigned.
    statement: "update cards set assignee_id",
    before: "Ada,Grace",
    after: "Ada",
    invited: true,
    request: (boardId: number, userId: number) => ["DELETE", `/api/boards/${boardId}/members/${userId}`, undefined],
  },
])("$what that loses the database", ({ statement, before, after, invited, request }) => {
  async function arrange() {
    const { client, board } = await setUp();
    const grace = await server.client().post("/api/signup", { name: "Grace", email: "grace@example.com", password: "correct horse" });
    if (invited) {
      await invite(client, board.id, "grace@example.com");
      await client.request("PATCH", `/api/cards/${board.cardIds.a}`, { assigneeId: grace.body.id });
    }
    const [method, path, body] = request(board.id, grace.body.id) as [string, string, unknown];
    const send = () => client.request(method, path, body);
    /** The members, with card a's assignee, so that half a removal would show. */
    const now = async () => {
      const details = (await client.get(`/api/boards/${board.id}`)).body as BoardDetails;
      const assignee = details.lists[0]!.cards[0]!.assigneeId;
      expect(assignee).toBe(invited && details.members.length === 2 ? grace.body.id : null);
      return details.members.map((m) => m.name).join();
    };
    return { client, send, now };
  }

  test.each(["cut", "stall"] as const)("by %s: 503, nothing changed, and it works again", async (fault) => {
    const { client, send, now } = await arrange();
    proxy.on(statement, fault);

    const response = await send();

    expect(response).toMatchObject(unavailable);
    expect(response.body).not.toHaveProperty("maybeSaved");
    expect(proxy.sprung()).toBe(true);
    await works(client);
    expect(await now()).toBe(before);
    await vi.waitFor(async () => expect((await send()).status).toBeLessThan(300), { timeout: 5000, interval: 200 });
    expect(await now()).toBe(after);
  });

  test("down: 503, and nothing changed once it is back", async () => {
    const { client, send, now } = await arrange();
    await proxy.down();

    expect(await send()).toMatchObject(unavailable);

    await proxy.up();
    await works(client);
    expect(await now()).toBe(before);
  });

  test("with the reply to its commit lost: 503 that says it may have been saved", async () => {
    const { client, send, now } = await arrange();
    proxy.on("commit", "lose-reply", { after: statement });

    expect(await send()).toMatchObject({ status: 503, body: { maybeSaved: true } });

    await works(client);
    expect(await now()).toBe(after);
  });
});
