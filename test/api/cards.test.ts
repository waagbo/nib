import { afterAll, beforeAll, describe, expect, test } from "vitest";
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
let strangerId: number;

beforeAll(async () => {
  database = await createDatabase();
  server = await startApp({ databaseUrl: database.url });
  await waitUntilReady(server.client());
  owner = server.client();
  await signUp(owner);
  member = server.client();
  ({ id: memberId, email: memberEmail } = await signUp(member, "Grace"));
  stranger = server.client();
  strangerId = (await signUp(stranger, "Eve")).id;
});

afterAll(async () => {
  await server.close();
  await database.drop();
});

async function shared(lists: Record<string, string[]> = { "To do": ["a", "b", "c"], Done: ["d"] }) {
  const board = await createBoard(owner, lists);
  await invite(owner, board.id, memberEmail);
  return board;
}

const patch = (client: Client, id: number | string, body?: unknown) => client.request("PATCH", `/api/cards/${id}`, body);
const remove = (client: Client, id: number | string) => client.request("DELETE", `/api/cards/${id}`);
const cardOf = async (boardId: number, id: number) => {
  const board = (await owner.get(`/api/boards/${boardId}`)).body;
  return board.lists.flatMap((list: { cards: { id: number }[] }) => list.cards).find((c: { id: number }) => c.id === id);
};

describe("editing a card", () => {
  test("a member changes the title, description and due date", async () => {
    const board = await shared();

    const response = await patch(member, board.cardIds.b!, {
      title: " Beta ",
      description: "one\n two ",
      dueDate: "2028-02-29",
    });

    const card = { id: board.cardIds.b, title: "Beta", description: "one\n two ", dueDate: "2028-02-29", position: 1 };
    expect(response).toMatchObject({ status: 200, body: card });
    expect(await cardOf(board.id, board.cardIds.b!)).toMatchObject(card);
  });

  test("only the fields that are sent change, so the last save of each field wins", async () => {
    const board = await shared();
    const id = board.cardIds.a!;
    await patch(owner, id, { title: "Alpha", description: "kept", dueDate: "2027-03-01" });

    await patch(member, id, { description: "newer" });
    expect(await cardOf(board.id, id)).toMatchObject({ title: "Alpha", description: "newer", dueDate: "2027-03-01" });
    await patch(owner, id, { dueDate: null });
    await patch(owner, id, { description: "" });
    expect(await cardOf(board.id, id)).toMatchObject({ title: "Alpha", description: "", dueDate: null });
  });

  test.each(["0001-01-01", "9999-12-31", "2000-02-29"])("takes the due date %s", async (dueDate) => {
    const board = await shared();
    expect(await patch(owner, board.cardIds.a!, { dueDate })).toMatchObject({ status: 200, body: { dueDate } });
  });

  test("assigneeId takes a member of the board or null", async () => {
    const board = await shared();
    const id = board.cardIds.a!;

    expect(await patch(owner, id, { assigneeId: memberId })).toMatchObject({ status: 200, body: { assigneeId: memberId } });
    expect(await patch(owner, id, { assigneeId: strangerId })).toMatchObject({
      status: 400,
      body: { error: "assigneeId is not a member of this board" },
    });
    expect((await cardOf(board.id, id)).assigneeId).toBe(memberId);
    expect(await patch(owner, id, { assigneeId: null })).toMatchObject({ status: 200, body: { assigneeId: null } });
  });

  test.each([
    [{ title: "" }, "title is required"],
    [{ title: "  \n " }, "title is required"],
    [{ title: null }, "title must be text"],
    [{ title: 5 }, "title must be text"],
    [{ description: null }, "description must be text"],
    [{ dueDate: "2027-02-29" }, "dueDate is not valid"],
    [{ dueDate: "2027-04-31" }, "dueDate is not valid"],
    [{ dueDate: "2027-13-01" }, "dueDate is not valid"],
    [{ dueDate: "01.03.2027" }, "dueDate is not valid"],
    [{ dueDate: "2027-03-01T00:00:00Z" }, "dueDate is not valid"],
    [{ dueDate: "" }, "dueDate is not valid"],
    [{ dueDate: "0000-01-01" }, "The request has a value that cannot be stored"],
    [{ title: "a\u0000b" }, "The request has a value that cannot be stored"],
    [{}, "title, description, dueDate or assigneeId is required"],
  ])("refuses %j", async (body, error) => {
    const board = await shared();
    const before = await cardOf(board.id, board.cardIds.a!);

    // Also with a good field beside it, so nothing is half saved.
    const sent = Object.keys(body).length === 0 || "description" in body ? body : { description: "new", ...body };
    expect(await patch(owner, board.cardIds.a!, sent)).toMatchObject({ status: 400, body: { error } });
    expect(await cardOf(board.id, board.cardIds.a!)).toEqual(before);
  });
});

describe("deleting a card", () => {
  test("a member deletes it, and the others close the gap", async () => {
    const board = await shared();

    expect(await remove(member, board.cardIds.a!)).toMatchObject({ status: 204 });

    expect(await readLayout(owner, board.id)).toEqual({ "To do": ["b", "c"], Done: ["d"] });
    expect(await remove(owner, board.cardIds.a!)).toMatchObject({ status: 404, body: { error: "Card not found" } });
    expect((await patch(owner, board.cardIds.a!, { title: "back" })).status).toBe(404);
  });

  test("deletions, moves and additions at the same time leave no gap or duplicate", async () => {
    const board = await shared({ "To do": ["a", "b", "c", "d", "e", "f"], Done: ["g"] });

    const results = await Promise.all([
      remove(owner, board.cardIds.a!),
      remove(member, board.cardIds.c!),
      remove(member, board.cardIds.e!),
      owner.post(`/api/cards/${board.cardIds.f}/move`, { listId: board.listIds["To do"], position: 0 }),
      member.post(`/api/cards/${board.cardIds.b}/move`, { listId: board.listIds.Done, position: 0 }),
      owner.post(`/api/lists/${board.listIds["To do"]}/cards`, { title: "h" }),
    ]);

    expect(results.map((r) => r.status)).toEqual([204, 204, 204, 200, 200, 201]);
    const layout = await readLayout(owner, board.id); // checks that positions count from 0
    expect(layout.Done).toEqual(["b", "g"]);
    expect([...layout["To do"]!].sort()).toEqual(["d", "f", "h"]);
  });

  test("two deletions of one card: one succeeds", async () => {
    const board = await shared();
    const results = await Promise.all([remove(owner, board.cardIds.b!), remove(member, board.cardIds.b!)]);
    expect(results.map((r) => r.status).sort()).toEqual([204, 404]);
    expect((await readLayout(owner, board.id))["To do"]).toEqual(["a", "c"]);
  });
});

describe("access", () => {
  test("without a session 401, a non-member 404, also for a body that is wrong", async () => {
    const board = await shared();
    const id = board.cardIds.a!;

    for (const body of [{ title: "x" }, { title: "" }, "{not json"]) {
      expect((await patch(server.client(), id, body)).status).toBe(401);
      expect(await patch(stranger, id, body)).toMatchObject({ status: 404, body: { error: "Card not found" } });
    }
    expect((await remove(server.client(), id)).status).toBe(401);
    expect((await remove(stranger, id)).status).toBe(404);
    for (const bad of ["0", "-1", "abc", "99999999999"]) {
      expect((await patch(owner, bad, { title: "x" })).status).toBe(404);
      expect((await remove(owner, bad)).status).toBe(404);
    }
    expect((await cardOf(board.id, id)).title).toBe("a");
  });
});
