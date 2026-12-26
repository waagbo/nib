import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { signUp, startApp, waitUntilReady, type Client } from "../support/app.js";
import { addMember, createBoard, readLayout } from "../support/board.js";
import { createDatabase } from "../support/database.js";

let database: Awaited<ReturnType<typeof createDatabase>>;
let server: Awaited<ReturnType<typeof startApp>>;
let ada: Client;
let adaId: number;

beforeAll(async () => {
  database = await createDatabase();
  server = await startApp({ databaseUrl: database.url });
  await waitUntilReady(server.client());
  ada = server.client();
  adaId = (await signUp(ada)).id;
});

afterAll(async () => {
  await server.close();
  await database.drop();
});

describe("boards", () => {
  test("a new board belongs to its creator and is listed for them only", async () => {
    const owner = server.client();
    const { id: ownerId } = await signUp(owner);
    const other = server.client();
    await signUp(other);
    expect(await owner.get("/api/boards")).toMatchObject({ status: 200, body: [] });

    const created = await owner.post("/api/boards", { name: " Roadmap " });

    expect(created).toMatchObject({ status: 201, body: { id: expect.any(Number), name: "Roadmap", ownerId } });
    expect((await owner.get("/api/boards")).body).toEqual([created.body]);
    expect((await other.get("/api/boards")).body).toEqual([]);
  });

  test("a board comes with its members, and its lists and cards in order", async () => {
    const board = await createBoard(ada, { "To do": ["one", "two"], Done: [] });

    const response = await ada.get(`/api/boards/${board.id}`);

    expect(response.body).toEqual({
      id: board.id,
      name: "Project",
      ownerId: adaId,
      members: [{ id: adaId, name: "Ada", email: expect.any(String) }],
      lists: [
        {
          id: board.listIds["To do"],
          name: "To do",
          position: 0,
          cards: ["one", "two"].map((title, position) => ({
            id: board.cardIds[title],
            listId: board.listIds["To do"],
            title,
            description: "",
            dueDate: null,
            assigneeId: null,
            position,
          })),
        },
        { id: board.listIds.Done, name: "Done", position: 1, cards: [] },
      ],
    });
  });

  test("a new list and a new card answer 201 and are placed last", async () => {
    const board = await createBoard(ada, { "To do": ["one"] });

    const list = await ada.post(`/api/boards/${board.id}/lists`, { name: "Doing" });
    const card = await ada.post(`/api/lists/${board.listIds["To do"]}/cards`, {
      title: "two",
      description: "Details",
      dueDate: "2027-03-01",
      assigneeId: adaId,
    });

    expect(list).toMatchObject({ status: 201, body: { name: "Doing", position: 1 } });
    expect(card).toMatchObject({
      status: 201,
      body: { title: "two", description: "Details", dueDate: "2027-03-01", assigneeId: adaId, position: 1 },
    });
  });

  test("lists and cards created at the same time get their own positions", async () => {
    const board = await createBoard(ada, { "To do": [] });

    const responses = await Promise.all([
      ...["a", "b", "c", "d"].map((title) => ada.post(`/api/lists/${board.listIds["To do"]}/cards`, { title })),
      ...["e", "f", "g", "h"].map((name) => ada.post(`/api/boards/${board.id}/lists`, { name })),
    ]);

    expect(responses.map((r) => r.status)).toEqual(Array(8).fill(201));
    const layout = await readLayout(ada, board.id);
    expect(layout["To do"]!.sort()).toEqual(["a", "b", "c", "d"]);
    expect(Object.keys(layout)).toHaveLength(5);
  });

  test.each([
    ["a board without a name", "/api/boards", {}, "name is required"],
    ["a list with a blank name", "/api/boards/:board/lists", { name: " " }, "name is required"],
    ["a card without a title", "/api/lists/:list/cards", {}, "title is required"],
    ["a due date that is not a date", "/api/lists/:list/cards", { title: "x", dueDate: "soon" }, "dueDate is not valid"],
    ["a day that does not exist", "/api/lists/:list/cards", { title: "x", dueDate: "2027-02-30" }, "dueDate is not valid"],
    ["an assignee who is no member", "/api/lists/:list/cards", { title: "x", assigneeId: 999999 }, "assigneeId is not a member of this board"],
    ["a move without a position", "/api/cards/:card/move", { listId: 1 }, "position is required"],
    ["a move to a negative position", "/api/cards/:card/move", { listId: 1, position: -1 }, "position is not valid"],
    ["a move to half a position", "/api/cards/:card/move", { listId: 1, position: 0.5 }, "position must be a number"],
  ])("answers 400 for %s", async (_case, path, body, error) => {
    const board = await createBoard(ada, { "To do": ["one"] });
    const url = path
      .replace(":board", String(board.id))
      .replace(":list", String(board.listIds["To do"]))
      .replace(":card", String(board.cardIds.one));

    expect(await ada.post(url, body)).toMatchObject({ status: 400, body: { error } });
  });
});

test("an assignee who has an account but is no member is refused", async () => {
  const board = await createBoard(ada, { "To do": [] });
  const { id } = await signUp(server.client(), "Eve");

  const response = await ada.post(`/api/lists/${board.listIds["To do"]}/cards`, { title: "x", assigneeId: id });

  expect(response).toMatchObject({ status: 400, body: { error: "assigneeId is not a member of this board" } });
  expect(await readLayout(ada, board.id)).toEqual({ "To do": [] });
});

test("ids of nine and of ten digits work, up to the largest the database has", async () => {
  const { default: pg } = await import("pg");
  const db = new pg.Client({ connectionString: database.url });
  await db.connect();
  try {
    for (const id of [999_999_999, 1_000_000_000, 2_147_483_647]) {
      await db.query(`ALTER TABLE boards ALTER COLUMN id RESTART WITH ${id}`);
      const board = await ada.post("/api/boards", { name: "Late" });
      expect(board.body.id).toBe(id);
      expect((await ada.get(`/api/boards/${id}`)).status, String(id)).toBe(200);
    }
  } finally {
    await db.query("ALTER TABLE boards ALTER COLUMN id RESTART WITH 1000");
    await db.end();
  }
  expect((await ada.get("/api/boards/2147483648")).status).toBe(404);
  expect((await ada.get("/api/boards/9999999999")).status).toBe(404);
});

describe("access", () => {
  const requests = (board: Awaited<ReturnType<typeof createBoard>>) =>
    [
      ["GET", `/api/boards/${board.id}`, undefined],
      ["POST", `/api/boards/${board.id}/lists`, { name: "Mine now" }],
      ["POST", `/api/lists/${board.listIds["To do"]}/cards`, { title: "Mine now" }],
      ["POST", `/api/cards/${board.cardIds.one}/move`, { listId: board.listIds.Done, position: 0 }],
    ] as const;

  test("every board, list and card request gives 401 without a session", async () => {
    const board = await createBoard(ada, { "To do": ["one"], Done: [] });
    const all = [["GET", "/api/boards", undefined], ["POST", "/api/boards", { name: "x" }], ...requests(board)] as const;

    for (const [method, path, body] of all) {
      expect(await server.client().request(method, path, body), `${method} ${path}`).toMatchObject({
        status: 401,
        body: { error: "Not logged in" },
      });
    }
    // Before the request itself is looked at.
    expect((await server.client().post("/api/boards", {})).status).toBe(401);
    expect(await readLayout(ada, board.id)).toEqual({ "To do": ["one"], Done: [] });
  });

  test("a non-member gets 404 for each board, list and card request, and changes nothing", async () => {
    const board = await createBoard(ada, { "To do": ["one"], Done: [] });
    const stranger = server.client();
    await signUp(stranger, "Eve");

    for (const [method, path, body] of requests(board)) {
      expect(await stranger.request(method, path, body), `${method} ${path}`).toMatchObject({
        status: 404,
        body: { error: expect.stringMatching(/not found/i) },
      });
    }
    expect(await readLayout(ada, board.id)).toEqual({ "To do": ["one"], Done: [] });
  });

  test.each(["999999", "abc", "-1", "1.5", "99999999999"])("an id of %s gives 404", async (id) => {
    expect((await ada.get(`/api/boards/${id}`)).status).toBe(404);
    expect((await ada.post(`/api/boards/${id}/lists`, { name: "x" })).status).toBe(404);
    expect((await ada.post(`/api/lists/${id}/cards`, { title: "x" })).status).toBe(404);
    expect((await ada.post(`/api/cards/${id}/move`, { listId: 1, position: 0 })).status).toBe(404);
  });
});

describe("moving a card", () => {
  const start = { "To do": ["a", "b", "c"], Done: ["x", "y"], Empty: [] };

  test.each([
    ["down within its list", "a", "To do", 2, { "To do": ["b", "c", "a"] }],
    ["up within its list", "c", "To do", 0, { "To do": ["c", "a", "b"] }],
    ["to where it is", "b", "To do", 1, {}],
    ["to the middle of another list", "b", "Done", 1, { "To do": ["a", "c"], Done: ["x", "b", "y"] }],
    ["to the start of another list", "b", "Done", 0, { "To do": ["a", "c"], Done: ["b", "x", "y"] }],
    ["to an empty list", "a", "Empty", 0, { "To do": ["b", "c"], Empty: ["a"] }],
    ["past the end, which means last", "a", "Done", 99, { "To do": ["b", "c"], Done: ["x", "y", "a"] }],
  ])("%s", async (_case, title, to, position, changed) => {
    const board = await createBoard(ada, start);

    const response = await ada.post(`/api/cards/${board.cardIds[title]}/move`, {
      listId: board.listIds[to],
      position,
    });

    expect(response).toMatchObject({ status: 200, body: { id: board.cardIds[title], listId: board.listIds[to] } });
    const layout = await readLayout(ada, board.id);
    expect(layout).toEqual({ ...start, ...changed });
    expect(response.body.position).toBe(layout[to]!.indexOf(title));
  });

  test("answers 400 for a list of another board, or one that does not exist", async () => {
    const board = await createBoard(ada, { "To do": ["a"] });
    const other = await createBoard(ada, { Elsewhere: [] });

    for (const listId of [other.listIds.Elsewhere, 999999]) {
      expect(await ada.post(`/api/cards/${board.cardIds.a}/move`, { listId, position: 0 })).toMatchObject({
        status: 400,
        body: { error: "listId is not a list of this board" },
      });
    }
    expect(await readLayout(ada, board.id)).toEqual({ "To do": ["a"] });
  });

  test("shows the same order to every member", async () => {
    const board = await createBoard(ada, { "To do": ["a", "b"], Done: [] });
    const grace = server.client();
    const { id } = await signUp(grace, "Grace");
    await addMember(database.url, board.id, id);

    await grace.post(`/api/cards/${board.cardIds.b}/move`, { listId: board.listIds["To do"], position: 0 });
    await ada.post(`/api/cards/${board.cardIds.a}/move`, { listId: board.listIds.Done, position: 0 });

    const expected = { "To do": ["b"], Done: ["a"] };
    expect(await readLayout(ada, board.id)).toEqual(expected);
    expect(await readLayout(grace, board.id)).toEqual(expected);
  });

  test("moves at the same time leave positions counting from 0, with every card once", async () => {
    const titles = Array.from({ length: 12 }, (_, index) => `card ${index}`);
    const board = await createBoard(ada, { left: titles.slice(0, 6), right: titles.slice(6) });
    const sides = [board.listIds.left, board.listIds.right];

    for (let round = 0; round < 5; round++) {
      const responses = await Promise.all(
        titles.map((title, index) =>
          ada.post(`/api/cards/${board.cardIds[title]}/move`, {
            listId: sides[(index + round) % 2],
            position: (index * 5 + round) % 4,
          }),
        ),
      );

      expect(responses.map((r) => r.status)).toEqual(Array(12).fill(200));
      const layout = await readLayout(ada, board.id); // checks the positions
      expect(Object.values(layout).flat().sort()).toEqual([...titles].sort());
    }
  });
});
