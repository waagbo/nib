import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { apiClient } from "../support/client.js";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(() => server?.close());

const visitor = () => apiClient(() => server.url);

let signups = 0;
/** A client logged in as a new User. */
async function newUser(name = "Ada Lovelace") {
  const client = visitor();
  const email = `user${++signups}@example.com`;
  const signup = await client.post("/api/signup", { name, email, password: "analytical" });
  return Object.assign(client, { user: signup.body as { id: number; name: string; email: string } });
}

describe("creating and listing Boards", () => {
  test("a new User has no Boards", async () => {
    const ada = await newUser();

    const boards = await ada.get("/api/boards");

    expect(boards.status).toBe(200);
    expect(boards.body).toEqual([]);
  });

  test("creating a Board makes the User its Owner", async () => {
    const ada = await newUser();

    const created = await ada.post("/api/boards", { name: "  Engine  " });

    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: expect.any(Number), name: "Engine", ownerId: ada.user.id });
    expect((await ada.get("/api/boards")).body).toEqual([created.body]);
  });

  test("lists only the Boards the User is a Member of", async () => {
    const ada = await newUser();
    const grace = await newUser("Grace Hopper");
    const hers = (await ada.post("/api/boards", { name: "Engine" })).body;
    const theirs = (await grace.post("/api/boards", { name: "Compiler" })).body;

    expect((await ada.get("/api/boards")).body).toEqual([hers]);
    expect((await grace.get("/api/boards")).body).toEqual([theirs]);
  });

  test.each([
    ["a blank name", { name: "   " }],
    ["no name", {}],
  ])("answers 400 for %s", async (_case, body) => {
    const ada = await newUser();

    const response = await ada.post("/api/boards", body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Enter a name for the board" });
    expect((await ada.get("/api/boards")).body).toEqual([]);
  });
});

/** A Board with its Owner, another Member and a User who is neither. */
async function boardWithPeople() {
  const owner = await newUser("Ada Lovelace");
  const member = await newUser("Grace Hopper");
  const outsider = await newUser("Mallory");
  const board = (await owner.post("/api/boards", { name: "Engine" })).body;
  await server.addMember(board.id, member.user.id);
  return { owner, member, outsider, board, path: `/api/boards/${board.id}` };
}

describe("opening a Board", () => {
  test("answers with its Members and its Lists, none to start with", async () => {
    const { owner, member, board, path } = await boardWithPeople();

    const opened = await member.get(path);

    expect(opened.status).toBe(200);
    expect(opened.body).toEqual({ ...board, members: [owner.user, member.user], lists: [] });
  });
});

describe("renaming a Board", () => {
  test.each(["owner", "member"] as const)("is allowed for the %s", async (who) => {
    const people = await boardWithPeople();

    const renamed = await people[who].patch(people.path, { name: " Difference engine " });

    expect(renamed.status).toBe(200);
    expect(renamed.body).toEqual({ ...people.board, name: "Difference engine" });
    expect((await people.owner.get(people.path)).body.name).toBe("Difference engine");
  });

  test("answers 400 for a blank name and keeps the old one", async () => {
    const { owner, path } = await boardWithPeople();

    const response = await owner.patch(path, { name: "  " });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Enter a name for the board" });
    expect((await owner.get(path)).body.name).toBe("Engine");
  });
});

describe("deleting a Board", () => {
  test("by the Owner removes it for every Member", async () => {
    const { owner, member, path } = await boardWithPeople();

    const deleted = await owner.delete(path);

    expect(deleted.status).toBe(204);
    expect((await owner.get(path)).status).toBe(404);
    expect((await member.get("/api/boards")).body).toEqual([]);
  });

  test("by another Member is refused with 403", async () => {
    const { member, board, path } = await boardWithPeople();

    const response = await member.delete(path);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: "Only the owner can delete the board" });
    expect((await member.get("/api/boards")).body).toEqual([board]);
  });
});

const boardRequests = [
  ["GET", (client: ReturnType<typeof visitor>, path: string) => client.get(path)],
  ["PATCH", (client: ReturnType<typeof visitor>, path: string) => client.patch(path, { name: "Mine now" })],
  ["PATCH with a blank name", (client: ReturnType<typeof visitor>, path: string) => client.patch(path, { name: "" })],
  ["DELETE", (client: ReturnType<typeof visitor>, path: string) => client.delete(path)],
] as const;

describe("a Board is hidden from others", () => {
  test.each(boardRequests)("%s answers 404 to a non-Member, the same as for no Board", async (_method, send) => {
    const { owner, outsider, board, path } = await boardWithPeople();

    const response = await send(outsider, path);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Board not found" });
    expect(await send(outsider, "/api/boards/999999")).toEqual(response);
    expect((await owner.get(path)).body.name).toBe(board.name);
  });

  test.each(["abc", "1.5", "-1", "0x1", "99999999999999999999"])("the address of Board %s answers 404", async (id) => {
    const ada = await newUser();

    const response = await ada.get(`/api/boards/${id}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Board not found" });
  });

  test.each(boardRequests)("%s answers 401 to a visitor", async (_method, send) => {
    const { path } = await boardWithPeople();

    expect((await send(visitor(), path)).status).toBe(401);
  });

  test.each([
    ["GET", () => visitor().get("/api/boards")],
    ["POST", () => visitor().post("/api/boards", { name: "Engine" })],
  ])("%s /api/boards answers 401 to a visitor", async (_method, send) => {
    expect((await send()).status).toBe(401);
  });
});

test("a restart keeps Boards and their Members", async () => {
  const { member, board } = await boardWithPeople();

  await server.restart();

  expect((await member.get("/api/boards")).body).toEqual([board]);
});
