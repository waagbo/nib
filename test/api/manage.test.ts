import pg from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { signUp, startApp, waitUntilReady, type Client } from "../support/app.js";
import { createBoard, invite, readLayout } from "../support/board.js";
import { createDatabase } from "../support/database.js";

let database: Awaited<ReturnType<typeof createDatabase>>;
let server: Awaited<ReturnType<typeof startApp>>;
let owner: Client;
let member: Client;
let memberId: number;
let memberEmail: string;
let stranger: Client;

beforeAll(async () => {
  database = await createDatabase();
  server = await startApp({ databaseUrl: database.url });
  await waitUntilReady(server.client());
  owner = server.client();
  await signUp(owner);
  member = server.client();
  ({ id: memberId, email: memberEmail } = await signUp(member, "Grace"));
  stranger = server.client();
  await signUp(stranger, "Eve");
});

afterAll(async () => {
  await server.close();
  await database.drop();
});

/** A board of `owner` that `member` belongs to. */
async function shared(lists: Record<string, string[]> = { "To do": ["a", "b"], Doing: ["c"], Done: [] }) {
  const board = await createBoard(owner, lists);
  await invite(owner, board.id, memberEmail);
  return board;
}

const patch = (client: Client, path: string, body?: unknown) => client.request("PATCH", path, body);
const remove = (client: Client, path: string) => client.request("DELETE", path);

describe("renaming a board", () => {
  test("the owner renames it", async () => {
    const board = await shared();

    const response = await patch(owner, `/api/boards/${board.id}`, { name: " Roadmap " });

    expect(response).toMatchObject({ status: 200, body: { id: board.id, name: "Roadmap", ownerId: expect.any(Number) } });
    expect((await member.get(`/api/boards/${board.id}`)).body.name).toBe("Roadmap");
  });

  test.each([
    ["no name", {}],
    ["a blank name", { name: "  " }],
  ])("answers 400 for %s", async (_case, body) => {
    const board = await shared();

    expect(await patch(owner, `/api/boards/${board.id}`, body)).toMatchObject({
      status: 400,
      body: { error: "name is required" },
    });
  });
});

describe("deleting a board", () => {
  test("the owner deletes it with everything on it", async () => {
    const board = await shared();
    const other = await shared();

    expect((await remove(owner, `/api/boards/${board.id}`)).status).toBe(204);

    expect((await owner.get(`/api/boards/${board.id}`)).status).toBe(404);
    expect((await patch(member, `/api/lists/${board.listIds["To do"]}`, { name: "x" })).status).toBe(404);
    expect((await member.post(`/api/cards/${board.cardIds.a}/move`, { listId: 1, position: 0 })).status).toBe(404);
    expect((await owner.get("/api/boards")).body.map((b: { id: number }) => b.id)).not.toContain(board.id);
    expect(await readLayout(owner, other.id)).toEqual({ "To do": ["a", "b"], Doing: ["c"], Done: [] });
  });
});

test.each(["PATCH", "DELETE"])("%s on a board answers 403 to a member, 404 to others and 401 without a session", async (method) => {
  const board = await shared();
  const send = (client: Client) =>
    client.request(method, `/api/boards/${board.id}`, method === "PATCH" ? { name: "Mine" } : undefined);

  expect(await send(member)).toMatchObject({ status: 403, body: { error: "Only the owner of the board can do this" } });
  expect(await send(stranger)).toMatchObject({ status: 404, body: { error: "Board not found" } });
  expect((await send(server.client())).status).toBe(401);

  expect((await owner.get(`/api/boards/${board.id}`)).body.name).toBe("Project");
});

describe("changing a list", () => {
  test("a member renames it, and it keeps its place and cards", async () => {
    const board = await shared();

    const response = await patch(member, `/api/lists/${board.listIds.Doing}`, { name: " Now " });

    expect(response).toMatchObject({ status: 200, body: { id: board.listIds.Doing, name: "Now", position: 1 } });
    expect(Object.entries(await readLayout(owner, board.id))).toEqual([["To do", ["a", "b"]], ["Now", ["c"]], ["Done", []]]);
  });

  test.each([
    ["right", "To do", 2, ["Doing", "Done", "To do"]],
    ["left", "Done", 0, ["Done", "To do", "Doing"]],
    ["to where it is", "Doing", 1, ["To do", "Doing", "Done"]],
    ["past the end, which means last", "To do", 99, ["Doing", "Done", "To do"]],
  ])("a list moves %s", async (_case, name, position, order) => {
    const board = await shared();

    const response = await patch(member, `/api/lists/${board.listIds[name]}`, { position });

    expect(response).toMatchObject({ status: 200, body: { name, position: order.indexOf(name) } });
    const layout = await readLayout(owner, board.id); // checks that positions count from 0
    expect(Object.keys(layout)).toEqual(order);
    expect(layout["To do"]).toEqual(["a", "b"]);
  });

  test("takes a name and a position at once", async () => {
    const board = await shared();

    const response = await patch(owner, `/api/lists/${board.listIds.Done}`, { name: "Shipped", position: 0 });

    expect(response).toMatchObject({ status: 200, body: { name: "Shipped", position: 0 } });
  });

  test.each([
    ["nothing to change", {}, "name or position is required"],
    ["a blank name", { name: " " }, "name is required"],
    ["a negative position", { position: -1 }, "position is not valid"],
    ["half a position", { position: 0.5 }, "position must be a number"],
    ["a name that is not text", { name: 3 }, "name must be text"],
  ])("answers 400 for %s", async (_case, body, error) => {
    const board = await shared();

    expect(await patch(owner, `/api/lists/${board.listIds.Done}`, body)).toMatchObject({ status: 400, body: { error } });
  });
});

test("deleting a list removes its cards, and the lists after it move up", async () => {
  const board = await shared();

  expect((await remove(member, `/api/lists/${board.listIds["To do"]}`)).status).toBe(204);

  expect(Object.entries(await readLayout(owner, board.id))).toEqual([["Doing", ["c"]], ["Done", []]]);
  expect((await owner.post(`/api/cards/${board.cardIds.a}/move`, { listId: board.listIds.Done, position: 0 })).status).toBe(404);
});

test("a card moved out of a list before the delete is not taken along", async () => {
  const board = await shared();

  await owner.post(`/api/cards/${board.cardIds.a}/move`, { listId: board.listIds.Done, position: 0 });
  await remove(owner, `/api/lists/${board.listIds["To do"]}`);

  expect(await readLayout(owner, board.id)).toEqual({ Doing: ["c"], Done: ["a"] });
});

test("a list request answers 404 to a non-member and 401 without a session, and changes nothing", async () => {
  const board = await shared();
  const path = `/api/lists/${board.listIds["To do"]}`;

  expect(await patch(stranger, path, { name: "Mine" })).toMatchObject({ status: 404, body: { error: "List not found" } });
  expect(await remove(stranger, path)).toMatchObject({ status: 404, body: { error: "List not found" } });
  expect((await patch(server.client(), path, { name: "Mine" })).status).toBe(401);
  expect((await remove(server.client(), path)).status).toBe(401);
  for (const id of ["999999", "abc", "2147483648"]) {
    expect((await patch(owner, `/api/lists/${id}`, { name: "x" })).status).toBe(404);
    expect((await remove(owner, `/api/lists/${id}`)).status).toBe(404);
    expect((await remove(owner, `/api/boards/${id}`)).status).toBe(404);
  }
  expect(Object.keys(await readLayout(owner, board.id))).toEqual(["To do", "Doing", "Done"]);
});

test("members who reorder, add and delete lists at the same time leave positions counting from 0", async () => {
  const names = ["a", "b", "c", "d", "e", "f"];
  const board = await shared(Object.fromEntries(names.map((name) => [name, []])));

  const responses = await Promise.all([
    patch(owner, `/api/lists/${board.listIds.a}`, { position: 5 }),
    patch(member, `/api/lists/${board.listIds.f}`, { position: 0 }),
    remove(owner, `/api/lists/${board.listIds.b}`),
    remove(member, `/api/lists/${board.listIds.e}`),
    owner.post(`/api/boards/${board.id}/lists`, { name: "g" }),
    member.post(`/api/boards/${board.id}/lists`, { name: "h" }),
    patch(member, `/api/lists/${board.listIds.c}`, { position: 4 }),
  ]);

  expect(responses.map((r) => r.status)).toEqual([200, 200, 204, 204, 201, 201, 200]);
  const layout = await readLayout(owner, board.id); // checks the positions
  expect(Object.keys(layout).sort()).toEqual(["a", "c", "d", "f", "g", "h"]);
});

/**
 * Sends a request while another change holds the board, and deletes the list
 * before that change ends.
 */
async function behindADelete(boardId: number, listId: number, request: () => ReturnType<Client["request"]>) {
  const db = new pg.Client({ connectionString: database.url });
  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT 1 FROM boards WHERE id = $1 FOR UPDATE", [boardId]);
    const response = request();
    await vi.waitFor(async () => {
      const waiting = await db.query(
        "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
      );
      expect(waiting.rowCount).toBe(1);
    });
    await db.query("DELETE FROM lists WHERE id = $1", [listId]);
    await db.query("COMMIT");
    return await response;
  } finally {
    await db.end();
  }
}

test.each([
  ["renaming the list", "List not found", (b: B) => patch(member, `/api/lists/${b.listIds["To do"]}`, { name: "x" })],
  ["moving the list", "List not found", (b: B) => patch(member, `/api/lists/${b.listIds["To do"]}`, { position: 1 })],
  ["deleting the list", "List not found", (b: B) => remove(member, `/api/lists/${b.listIds["To do"]}`)],
  ["adding a card to it", "List not found", (b: B) => member.post(`/api/lists/${b.listIds["To do"]}/cards`, { title: "x" })],
  ["moving one of its cards", "Card not found", (b: B) => member.post(`/api/cards/${b.cardIds.a}/move`, { listId: b.listIds.Done, position: 0 })],
])("%s that waits behind its deletion answers 404", async (_case, error, send) => {
  const board = await shared();

  const response = await behindADelete(board.id, board.listIds["To do"]!, () => send(board));

  expect(response).toMatchObject({ status: 404, body: { error } });
});

type B = Awaited<ReturnType<typeof createBoard>>;

test.each([
  ["PATCH", (b: B) => `/api/boards/${b.id}`, 403],
  ["PATCH", (b: B) => `/api/lists/${b.listIds["To do"]}`, 200],
  ["POST", (b: B) => `/api/boards/${b.id}/lists`, 200],
  ["POST", (b: B) => `/api/lists/${b.listIds["To do"]}/cards`, 200],
  ["POST", (b: B) => `/api/cards/${b.cardIds.a}/move`, 200],
  ["DELETE", (b: B) => `/api/boards/${b.id}`, 403],
  ["DELETE", (b: B) => `/api/lists/${b.listIds["To do"]}`, 200],
])("%s with a bad body says who may not send it before what is wrong with it", async (method, path, forMember) => {
  const board = await shared();

  for (const body of [{ name: 3, title: 3, listId: "x", position: -1 }, "{not json"]) {
    expect((await stranger.request(method, path(board), body)).status).toBe(404);
    expect((await server.client().request(method, path(board), body)).status).toBe(401);
    // A member who may do it is told what is wrong.
    if (method !== "DELETE" || forMember === 403) {
      expect((await member.request(method, path(board), body)).status).toBe(forMember === 403 ? 403 : 400);
    }
  }
  expect(await readLayout(owner, board.id)).toEqual({ "To do": ["a", "b"], Doing: ["c"], Done: [] });
});
