import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { signUp, startApp, waitUntilReady, type Client } from "../support/app.js";
import { createBoard, invite } from "../support/board.js";
import { createDatabase } from "../support/database.js";
import type { BoardDetails } from "../../src/shared/types.js";

let database: Awaited<ReturnType<typeof createDatabase>>;
let server: Awaited<ReturnType<typeof startApp>>;
let owner: Client;
let ownerUser: User;
let member: Client;
let grace: User;
let stranger: Client;
let eve: User;
type User = { id: number; name: string; email: string };

beforeAll(async () => {
  database = await createDatabase();
  server = await startApp({ databaseUrl: database.url });
  await waitUntilReady(server.client());
  owner = server.client();
  ownerUser = await signUp(owner);
  member = server.client();
  grace = await signUp(member, "Grace");
  stranger = server.client();
  eve = await signUp(stranger, "Eve");
});

afterAll(async () => {
  await server.close();
  await database.drop();
});

async function shared(lists: Record<string, string[]> = { "To do": ["a", "b"], Done: ["c"] }) {
  const board = await createBoard(owner, lists);
  await invite(owner, board.id, grace.email);
  return board;
}

const add = (client: Client, boardId: number | string, body?: unknown) =>
  client.request("POST", `/api/boards/${boardId}/members`, body);
const remove = (client: Client, boardId: number | string, userId: number | string) =>
  client.request("DELETE", `/api/boards/${boardId}/members/${userId}`);
const read = async (boardId: number) => (await owner.get(`/api/boards/${boardId}`)).body as BoardDetails;
const memberIds = async (boardId: number) => (await read(boardId)).members.map((m) => m.id);
const assignees = async (boardId: number) =>
  Object.fromEntries((await read(boardId)).lists.flatMap((l) => l.cards).map((c) => [c.title, c.assigneeId]));
const assign = (client: Client, cardId: number, assigneeId: number | null) =>
  client.request("PATCH", `/api/cards/${cardId}`, { assigneeId });

describe("inviting", () => {
  test("the owner adds a user by email, in any case of letters, and they see the board at once", async () => {
    const board = await createBoard(owner, { "To do": [] });
    expect((await member.get(`/api/boards/${board.id}`)).status).toBe(404);

    const response = await add(owner, board.id, { email: `  ${grace.email.toUpperCase()} ` });

    expect(response).toMatchObject({ status: 201 });
    expect(response.body).toEqual(grace);
    expect((await member.get(`/api/boards/${board.id}`)).body.members).toEqual([ownerUser, grace]);
    expect((await member.get("/api/boards")).body.map((b: { id: number }) => b.id)).toContain(board.id);
  });

  test("an unknown email gives no account", async () => {
    const board = await createBoard(owner, {});

    expect(await add(owner, board.id, { email: "nobody@example.com" })).toMatchObject({
      status: 400,
      body: { error: "There is no account with that email" },
    });
    expect(await memberIds(board.id)).toEqual([ownerUser.id]);
  });

  test("one who is a member already, the owner too, changes nothing and says so", async () => {
    const board = await shared();

    for (const email of [grace.email, ownerUser.email.toUpperCase()]) {
      expect(await add(owner, board.id, { email })).toMatchObject({
        status: 409,
        body: { error: "That user is already a member of this board" },
      });
    }
    expect(await memberIds(board.id)).toEqual([ownerUser.id, grace.id]);
  });

  test.each([
    [{}, "email is required"],
    [{ email: "  " }, "email is required"],
    [{ email: 5 }, "email must be text"],
    [{ email: "a".repeat(321) }, "email is too long"],
    [{ email: "a".repeat(320) }, "There is no account with that email"],
  ])("refuses %j", async (body, error) => {
    const board = await createBoard(owner, {});
    expect(await add(owner, board.id, body)).toMatchObject({ status: 400, body: { error } });
  });

  test("the same invite twice at once adds the user once", async () => {
    const board = await createBoard(owner, {});

    const results = await Promise.all(Array.from({ length: 5 }, () => add(owner, board.id, { email: eve.email })));

    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(await memberIds(board.id)).toEqual([ownerUser.id, eve.id]);
  });
});

describe("removing", () => {
  test("the owner removes a member, whose cards on this board only become unassigned", async () => {
    const board = await shared();
    const other = await shared();
    await assign(owner, board.cardIds.a!, grace.id);
    await assign(owner, board.cardIds.b!, ownerUser.id);
    await assign(owner, board.cardIds.c!, grace.id);
    await assign(owner, other.cardIds.a!, grace.id);

    expect(await remove(owner, board.id, grace.id)).toMatchObject({ status: 204 });

    expect(await memberIds(board.id)).toEqual([ownerUser.id]);
    expect(await assignees(board.id)).toEqual({ a: null, b: ownerUser.id, c: null });
    expect((await assignees(other.id)).a).toBe(grace.id);
    expect(await memberIds(other.id)).toEqual([ownerUser.id, grace.id]);
  });

  test("the removed user gets 404 for the board and everything on it, and can be invited again", async () => {
    const board = await shared();
    await remove(owner, board.id, grace.id);

    expect((await member.get(`/api/boards/${board.id}`)).status).toBe(404);
    expect((await member.get("/api/boards")).body.map((b: { id: number }) => b.id)).not.toContain(board.id);
    expect((await member.post(`/api/boards/${board.id}/lists`, { name: "x" })).status).toBe(404);
    expect((await member.post(`/api/lists/${board.listIds["To do"]}/cards`, { title: "x" })).status).toBe(404);
    expect((await assign(member, board.cardIds.a!, null)).status).toBe(404);
    expect(await assign(owner, board.cardIds.a!, grace.id)).toMatchObject({
      status: 400,
      body: { error: "assigneeId is not a member of this board" },
    });

    await invite(owner, board.id, grace.email);
    expect((await member.get(`/api/boards/${board.id}`)).status).toBe(200);
  });

  test("the owner cannot be removed", async () => {
    const board = await shared();

    expect(await remove(owner, board.id, ownerUser.id)).toMatchObject({
      status: 400,
      body: { error: "The owner cannot be removed" },
    });
    expect(await memberIds(board.id)).toEqual([ownerUser.id, grace.id]);
  });

  test("one who is not a member gives 404", async () => {
    const board = await shared();

    for (const userId of [eve.id, 999999, "abc", "0", "99999999999"]) {
      expect(await remove(owner, board.id, userId)).toMatchObject({ status: 404, body: { error: "Member not found" } });
    }
  });

  test("two removals of one member at once: one succeeds", async () => {
    const board = await shared();
    const results = await Promise.all([remove(owner, board.id, grace.id), remove(owner, board.id, grace.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([204, 404]);
  });
});

test("removal, assigning, adding cards and inviting at the same time never leave a non-member assigned", async () => {
  const titles = Array.from({ length: 8 }, (_, index) => `card ${index}`);
  const board = await shared({ "To do": titles });
  const listId = board.listIds["To do"]!;

  for (let round = 0; round < 8; round++) {
    const requests = [
      ...titles.slice(0, 4).map((title) => assign(owner, board.cardIds[title]!, grace.id)),
      owner.post(`/api/lists/${listId}/cards`, { title: `new ${round}`, assigneeId: grace.id }),
      ...titles.slice(4).map((title) => assign(member, board.cardIds[title]!, grace.id)),
    ];
    requests.splice(round, 0, remove(owner, board.id, grace.id));
    const results = await Promise.all(requests);

    expect(results.map((r) => r.status).filter((status) => status >= 500)).toEqual([]);
    expect(await memberIds(board.id)).toEqual([ownerUser.id]);
    expect(Object.values(await assignees(board.id)).filter((id) => id !== null)).toEqual([]);
    await invite(owner, board.id, grace.email);
  }
});

describe.each([
  ["inviting", (client: Client, id: number | string, body?: unknown) => add(client, id, body)],
  ["removing", (client: Client, id: number | string) => remove(client, id, grace.id)],
])("%s", (_what, send) => {
  test("answers 401 without a session, 404 to a non-member, 403 to a member, whatever the body", async () => {
    const board = await shared();

    for (const body of [{ email: eve.email }, {}, "{not json"]) {
      expect((await send(server.client(), board.id, body)).status).toBe(401);
      expect(await send(stranger, board.id, body)).toMatchObject({ status: 404, body: { error: "Board not found" } });
      expect(await send(member, board.id, body)).toMatchObject({
        status: 403,
        body: { error: "Only the owner of the board can do this" },
      });
    }
    expect((await send(owner, "99999999999", { email: eve.email })).status).toBe(404);
    expect(await memberIds(board.id)).toEqual([ownerUser.id, grace.id]);
  });
});
