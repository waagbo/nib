import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newEmail, start, visitor, type TestServer } from "./server.js";

let server: TestServer;
beforeAll(async () => {
  server = await start();
});
afterAll(() => server.close());

const error = { error: expect.any(String) };

async function signUp(name = "Ada") {
  const user = visitor(server);
  const { body } = await user.request("POST", "/api/signup", { name, email: newEmail(), password: "correct horse" });
  return { user, body };
}

describe("creating a Board", () => {
  it("makes the User its Owner and shows it on their front page", async () => {
    const { user, body: ada } = await signUp();

    const created = await user.request("POST", "/api/boards", { name: "  Launch  " });

    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: expect.any(Number), name: "Launch", ownerId: ada.id });
    expect(await user.request("GET", "/api/boards")).toMatchObject({ status: 200, body: [created.body] });
  });
});

async function createBoard(name = "Launch") {
  const owner = await signUp();
  const { body: board } = await owner.user.request("POST", "/api/boards", { name });
  return { ...owner, board, path: `/api/boards/${board.id}` };
}

describe("opening a Board", () => {
  it("shows its Members and that a new Board has no Lists", async () => {
    const { user, body: ada, board, path } = await createBoard();

    const opened = await user.request("GET", path);

    expect(opened.status).toBe(200);
    expect(opened.body).toEqual({ ...board, members: [ada], lists: [] });
  });

  it.each(["999999999", "99999999999999999999", "abc", "1.5", "-1", "0x1"])(
    "answers 404 to the id %s, which no Board has",
    async (id) => {
      const { user } = await signUp();

      expect(await user.request("GET", `/api/boards/${id}`)).toMatchObject({ status: 404, body: error });
    },
  );
});

describe("renaming a Board", () => {
  it("changes its name for later requests", async () => {
    const { user, board, path } = await createBoard();

    const renamed = await user.request("PATCH", path, { name: " Relaunch " });

    expect(renamed).toMatchObject({ status: 200, body: { ...board, name: "Relaunch" } });
    expect((await user.request("GET", path)).body.name).toBe("Relaunch");
  });
});

describe("deleting a Board", () => {
  it("removes it for its Owner", async () => {
    const { user, path } = await createBoard();

    expect((await user.request("DELETE", path)).status).toBe(204);
    expect((await user.request("GET", path)).status).toBe(404);
    expect((await user.request("GET", "/api/boards")).body).toEqual([]);
  });
});

describe("an outsider", () => {
  it("does not see the Board on their front page", async () => {
    await createBoard();
    const { user: outsider } = await signUp("Eve");

    expect((await outsider.request("GET", "/api/boards")).body).toEqual([]);
  });

  it.each([
    ["GET", undefined],
    ["PATCH", { name: "Mine now" }],
    ["PATCH", { name: "" }],
    ["DELETE", undefined],
  ])("gets the same 404 from %s %o as for a Board that does not exist", async (method, body) => {
    const { user: owner, board, path } = await createBoard();
    const { user: outsider } = await signUp("Eve");

    const response = await outsider.request(method, path, body);
    const missing = await outsider.request(method, "/api/boards/999999999", body);

    expect(response).toMatchObject({ status: 404, body: error });
    expect(response.body).toEqual(missing.body);
    expect((await owner.request("GET", path)).body).toMatchObject(board);
  });
});

describe("the board routes", () => {
  it.each([
    ["GET", "/api/boards"],
    ["POST", "/api/boards"],
    ["GET", "/api/boards/1"],
    ["PATCH", "/api/boards/1"],
    ["DELETE", "/api/boards/1"],
  ])("answer 401 to %s %s without a login", async (method, path) => {
    expect(await visitor(server).request(method, path)).toMatchObject({ status: 401, body: error });
  });

  it.each([
    ["no name", {}],
    ["a blank name", { name: "   " }],
    ["a name of 101 characters", { name: "a".repeat(101) }],
    ["a name that is not text", { name: 7 }],
  ])("answer 400 to %s", async (_, body) => {
    const { user, board, path } = await createBoard();

    expect(await user.request("POST", "/api/boards", body)).toMatchObject({ status: 400, body: error });
    expect(await user.request("PATCH", path, body)).toMatchObject({ status: 400, body: error });
    expect((await user.request("GET", "/api/boards")).body).toEqual([board]);
  });

  it("accept a name of 100 characters", async () => {
    const { user } = await signUp();

    expect((await user.request("POST", "/api/boards", { name: "a".repeat(100) })).status).toBe(201);
  });
});
