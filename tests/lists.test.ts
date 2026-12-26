import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBoard, signUp, start, visitor, type TestServer } from "./server.js";

let server: TestServer;
beforeAll(async () => {
  server = await start();
});
afterAll(() => server.close());

const error = { error: expect.any(String) };

/** A new Board, its Owner and Lists with these names on it. */
async function boardWithLists(...names: string[]) {
  const { user, board, path } = await createBoard(server);
  const lists: { id: number; name: string; position: number }[] = [];
  for (const name of names) lists.push((await user.request("POST", `${path}/lists`, { name })).body);
  /** The names on the Board, in order, after checking that positions count from 0 without gaps. */
  const order = async () => {
    const shown: { name: string; position: number }[] = (await user.request("GET", path)).body.lists;
    expect(shown.map((list) => list.position)).toEqual(shown.map((_, index) => index));
    return shown.map((list) => list.name);
  };
  return { user, board, path, lists, order };
}

describe("adding a List", () => {
  it("places it last", async () => {
    const { user, path } = await boardWithLists();

    const first = await user.request("POST", `${path}/lists`, { name: "  To do  " });
    const second = await user.request("POST", `${path}/lists`, { name: "Done" });

    expect(first).toMatchObject({ status: 201 });
    expect(first.body).toEqual({ id: expect.any(Number), name: "To do", position: 0 });
    expect(second.body).toMatchObject({ name: "Done", position: 1 });
    expect((await user.request("GET", path)).body.lists).toEqual([
      { ...first.body, cards: [] },
      { ...second.body, cards: [] },
    ]);
  });
});

describe("renaming a List", () => {
  it("changes its name for later requests", async () => {
    const { user, lists, order } = await boardWithLists("To do", "Done");

    const renamed = await user.request("PATCH", `/api/lists/${lists[1]!.id}`, { name: " Shipped " });

    expect(renamed.status).toBe(200);
    expect(renamed.body).toEqual({ id: lists[1]!.id, name: "Shipped", position: 1 });
    expect(await order()).toEqual(["To do", "Shipped"]);
  });
});

describe("moving a List", () => {
  it.each([
    ["A", 2, ["B", "C", "A", "D"]],
    ["D", 1, ["A", "D", "B", "C"]],
    ["B", 1, ["A", "B", "C", "D"]],
    ["B", 99, ["A", "C", "D", "B"]],
    ["C", 1e20, ["A", "B", "D", "C"]],
  ])("puts %s at position %d, and the others make room", async (name, position, expected) => {
    const { user, lists, order } = await boardWithLists("A", "B", "C", "D");
    const list = lists.find((each) => each.name === name)!;

    const moved = await user.request("PATCH", `/api/lists/${list.id}`, { position });

    expect(moved.status).toBe(200);
    expect(moved.body).toEqual({ id: list.id, name, position: expected.indexOf(name) });
    expect(await order()).toEqual(expected);
  });

  it("can rename it in the same request", async () => {
    const { user, lists, order } = await boardWithLists("A", "B");

    const changed = await user.request("PATCH", `/api/lists/${lists[0]!.id}`, { name: "Z", position: 1 });

    expect(changed.body).toEqual({ id: lists[0]!.id, name: "Z", position: 1 });
    expect(await order()).toEqual(["B", "Z"]);
  });

  it.each([
    ["a negative position", { position: -1 }],
    ["a position that is not whole", { position: 0.5 }],
    ["a position that is not a number", { position: "1" }],
    ["no position to speak of", { position: null }],
    ["neither a name nor a position", {}],
    ["a blank name beside a position", { name: " ", position: 1 }],
    ["a bad position beside a name", { name: "Z", position: -1 }],
  ])("answers 400 to %s, and changes nothing", async (_, body) => {
    const { user, lists, order } = await boardWithLists("A", "B");

    const response = await user.request("PATCH", `/api/lists/${lists[0]!.id}`, body);

    expect(response).toMatchObject({ status: 400, body: error });
    expect(await order()).toEqual(["A", "B"]);
  });
});

describe("deleting a List", () => {
  it.each([
    ["A", ["B", "C"]],
    ["B", ["A", "C"]],
    ["C", ["A", "B"]],
  ])("removes %s and closes the gap", async (name, expected) => {
    const { user, lists, order } = await boardWithLists("A", "B", "C");

    const deleted = await user.request("DELETE", `/api/lists/${lists.find((each) => each.name === name)!.id}`);

    expect(deleted.status).toBe(204);
    expect(await order()).toEqual(expected);
  });

  it("goes with its Board", async () => {
    const { user, path, lists } = await boardWithLists("A");

    expect((await user.request("DELETE", path)).status).toBe(204);
    expect((await user.request("PATCH", `/api/lists/${lists[0]!.id}`, { name: "Z" })).status).toBe(404);
  });
});

describe("requests at the same time", () => {
  const names = ["A", "B", "C", "D", "E", "F"];

  it("add every List, each with a place of its own", async () => {
    const { user, path, order } = await boardWithLists();

    const added = await Promise.all(names.map((name) => user.request("POST", `${path}/lists`, { name })));

    expect(added.map((response) => response.status)).toEqual(names.map(() => 201));
    expect((await order()).sort()).toEqual(names);
  });

  it("leave no gaps or duplicates when moving and deleting", async () => {
    const { user, lists, order } = await boardWithLists(...names);
    const [a, b, c, d, e, f] = lists.map((list) => `/api/lists/${list.id}`) as [string, string, string, string, string, string];

    const responses = await Promise.all([
      user.request("PATCH", a, { position: 5 }),
      user.request("PATCH", f, { position: 0 }),
      user.request("DELETE", b),
      user.request("PATCH", c, { position: 4 }),
      user.request("DELETE", d),
      user.request("PATCH", e, { position: 1 }),
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 200, 204, 200, 204, 200]);
    expect((await order()).sort()).toEqual(["A", "C", "E", "F"]);
  });
});

describe("an outsider, and a List that does not exist", () => {
  it.each([
    ["POST", "board", { name: "Mine now" }],
    ["PATCH", "list", { name: "Mine now" }],
    ["PATCH", "list", { position: -1 }],
    ["DELETE", "list", undefined],
  ])("get the same 404 from %s on a %s with %o", async (method, on, body) => {
    const { path, lists, order } = await boardWithLists("A", "B");
    const { user: outsider } = await signUp(server, "Eve");
    const target = (boardPath: string, listId: number) =>
      on === "board" ? `${boardPath}/lists` : `/api/lists/${listId}`;

    const response = await outsider.request(method, target(path, lists[0]!.id), body);
    const missing = await outsider.request(method, target("/api/boards/999999999", 999999999), body);

    expect(response).toMatchObject({ status: 404, body: error });
    expect(response.body).toEqual(missing.body);
    expect(await order()).toEqual(["A", "B"]);
  });

  it("include a List already deleted", async () => {
    const { user, lists } = await boardWithLists("A");
    const list = `/api/lists/${lists[0]!.id}`;
    await user.request("DELETE", list);

    expect(await user.request("DELETE", list)).toMatchObject({ status: 404, body: error });
    expect(await user.request("PATCH", list, { position: 0 })).toMatchObject({ status: 404, body: error });
  });
});

describe("a Member who is not the Owner", () => {
  it("can add, rename, move and delete Lists", async () => {
    const { user: owner, path, order } = await boardWithLists("A");
    const { user: member, body: bob } = await signUp(server, "Bob");
    await owner.request("POST", `${path}/members`, { email: bob.email });

    const added = await member.request("POST", `${path}/lists`, { name: "B" });
    const list = `/api/lists/${added.body.id}`;
    expect(added.status).toBe(201);
    expect((await member.request("PATCH", list, { name: "C", position: 0 })).status).toBe(200);
    expect(await order()).toEqual(["C", "A"]);
    expect((await member.request("DELETE", list)).status).toBe(204);
    expect(await order()).toEqual(["A"]);
  });
});

describe("the list routes", () => {
  it.each([
    ["POST", "/api/boards/1/lists"],
    ["PATCH", "/api/lists/1"],
    ["DELETE", "/api/lists/1"],
  ])("answer 401 to %s %s without a login", async (method, path) => {
    expect(await visitor(server).request(method, path)).toMatchObject({ status: 401, body: error });
  });

  it.each([
    ["no name", {}],
    ["a blank name", { name: "   " }],
    ["a name of 101 characters", { name: "a".repeat(101) }],
    ["a name that is not text", { name: 7 }],
  ])("answer 400 to %s", async (_, body) => {
    const { user, path, lists, order } = await boardWithLists("A");

    expect(await user.request("POST", `${path}/lists`, body)).toMatchObject({ status: 400, body: error });
    expect(await user.request("PATCH", `/api/lists/${lists[0]!.id}`, body)).toMatchObject({ status: 400, body: error });
    expect(await order()).toEqual(["A"]);
  });
});
