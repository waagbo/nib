import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testServer } from "./support.js";

let server: Awaited<ReturnType<typeof testServer>>;
beforeAll(async () => {
  server = await testServer();
});
afterAll(() => server.close());

let people = 0;
/** A newly signed up User in a browser of their own. */
async function signedUp() {
  const browser = server.client();
  const email = `user${++people}@example.com`;
  const { body: user } = await browser.post("/api/signup", { name: `User ${people}`, email, password: "correct horse" });
  return { browser, user };
}

/**
 * A Member who is not the Owner. Written straight to the database because the API can't
 * invite anyone yet; replace with the invite request when it exists.
 */
async function addedMember(boardId: number) {
  const member = await signedUp();
  const client = new pg.Client({ connectionString: server.databaseUrl });
  await client.connect();
  await client.query("INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)", [boardId, member.user.id]);
  await client.end();
  return member;
}

describe("creating a Board", () => {
  it("answers 201 with the Board, with the User as its Owner, and lists it", async () => {
    const { browser, user } = await signedUp();
    const created = await browser.post("/api/boards", { name: "Launch" });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: expect.any(Number), name: "Launch", ownerId: user.id });

    const boards = await browser.get("/api/boards");
    expect(boards.status).toBe(200);
    expect(boards.body).toEqual([created.body]);
  });
});

/** A Board and the browser of the Owner who just created it. */
async function ownedBoard(name = "Launch") {
  const owner = await signedUp();
  const { body: board } = await owner.browser.post("/api/boards", { name });
  return { ...owner, board, path: `/api/boards/${board.id}` };
}

const notFound = { status: 404, body: { error: "That board is no longer available" } };

describe("opening a Board", () => {
  it("shows a new Board with no Lists and its Owner as its only Member", async () => {
    const { browser, user, board, path } = await ownedBoard();
    const opened = await browser.get(path);
    expect(opened.status).toBe(200);
    expect(opened.body).toEqual({ ...board, members: [user], lists: [] });
  });

  it("looks as if it doesn't exist to someone who is not a Member", async () => {
    const { path } = await ownedBoard();
    const { browser } = await signedUp();
    expect(await browser.get(path)).toMatchObject(notFound);
    expect((await browser.get("/api/boards")).body).toEqual([]);
  });

  it.each(["999999", "abc", "1.5", "-1", "99999999999"])("answers 404 for the id %s", async (id) => {
    const { browser } = await signedUp();
    expect(await browser.get(`/api/boards/${id}`)).toMatchObject(notFound);
  });
});

describe("renaming a Board", () => {
  it("answers 200 with the renamed Board", async () => {
    const { browser, board, path } = await ownedBoard();
    const renamed = await browser.request("PATCH", path, { name: "Relaunch" });
    expect(renamed).toMatchObject({ status: 200, body: { ...board, name: "Relaunch" } });
    expect((await browser.get(path)).body.name).toBe("Relaunch");
  });

  it("is allowed for a Member who is not the Owner", async () => {
    const { board, path } = await ownedBoard();
    const { browser } = await addedMember(board.id);
    expect((await browser.request("PATCH", path, { name: "Ours" })).status).toBe(200);
  });

  it("answers 404 to a non-Member, whatever the name, and changes nothing", async () => {
    const { browser: owner, path } = await ownedBoard();
    const { browser } = await signedUp();
    expect(await browser.request("PATCH", path, { name: "Mine now" })).toMatchObject(notFound);
    expect(await browser.request("PATCH", path, { name: "" })).toMatchObject(notFound);
    expect((await owner.get(path)).body.name).toBe("Launch");
  });
});

describe("Board names", () => {
  it.each([
    ["no name", undefined, "Name can't be blank"],
    ["an empty name", "", "Name can't be blank"],
    ["a name of only spaces", "   ", "Name can't be blank"],
    ["a name of 201 characters", "a".repeat(201), "Name can be at most 200 characters"],
  ])("answer 400 for %s, on create and rename", async (_case, name, error) => {
    const { browser, path } = await ownedBoard();
    const refused = { status: 400, body: { error } };
    expect(await browser.post("/api/boards", { name })).toMatchObject(refused);
    expect(await browser.request("PATCH", path, { name })).toMatchObject(refused);
    expect((await browser.get("/api/boards")).body).toMatchObject([{ name: "Launch" }]);
  });

  it("may be 200 characters", async () => {
    const { browser, path } = await ownedBoard("a".repeat(200));
    expect((await browser.request("PATCH", path, { name: "b".repeat(200) })).status).toBe(200);
  });
});

describe("deleting a Board", () => {
  it("answers 204 to the Owner and removes it for every Member", async () => {
    const { browser, board, path } = await ownedBoard();
    const member = await addedMember(board.id);
    expect((await browser.request("DELETE", path)).status).toBe(204);
    expect(await browser.get(path)).toMatchObject(notFound);
    expect((await member.browser.get("/api/boards")).body).toEqual([]);
  });

  it("answers 403 to a Member who is not the Owner", async () => {
    const { browser: owner, board, path } = await ownedBoard();
    const { browser } = await addedMember(board.id);
    expect(await browser.request("DELETE", path)).toMatchObject({
      status: 403,
      body: { error: "Only the Owner can delete this board" },
    });
    expect((await owner.get(path)).status).toBe(200);
  });

  it("answers 404 to a non-Member and keeps the Board", async () => {
    const { browser: owner, path } = await ownedBoard();
    const { browser } = await signedUp();
    expect(await browser.request("DELETE", path)).toMatchObject(notFound);
    expect((await owner.get(path)).status).toBe(200);
  });
});

describe("without a session", () => {
  it.each([
    ["GET", "/api/boards"],
    ["POST", "/api/boards"],
    ["GET", "/api/boards/1"],
    ["PATCH", "/api/boards/1"],
    ["DELETE", "/api/boards/1"],
  ])("%s %s answers 401", async (method, path) => {
    expect((await server.client().request(method, path)).status).toBe(401);
  });
});
