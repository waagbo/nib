import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addedMember, ownedBoard, signedUp, testServer, type Client } from "./support.js";

let server: Awaited<ReturnType<typeof testServer>>;
beforeAll(async () => {
  server = await testServer();
});
afterAll(() => server.close());

describe("adding a List", () => {
  it("answers 201 with the List, placed last, and the Board shows the Lists in order", async () => {
    const { browser, path } = await ownedBoard(server);
    const first = await browser.post(`${path}/lists`, { name: "To do" });
    expect(first).toMatchObject({ status: 201, body: { id: expect.any(Number), name: "To do", position: 0 } });
    const second = await browser.post(`${path}/lists`, { name: "Doing" });
    expect(second.body.position).toBe(1);
    expect((await browser.get(path)).body.lists).toEqual([
      { ...first.body, cards: [] },
      { ...second.body, cards: [] },
    ]);
  });

  it("answers 400 for a blank or over-long name on a new List", async () => {
    const { browser, path } = await ownedBoard(server);
    for (const name of [undefined, " ", "x".repeat(201)]) {
      expect((await browser.post(`${path}/lists`, { name })).status).toBe(400);
    }
    expect((await browser.post(`${path}/lists`, { name: "x".repeat(200) })).status).toBe(201);
  });
});

const names = async (browser: Client, path: string) =>
  (await browser.get(path)).body.lists.map((list: { name: string; position: number }) => {
    return `${list.position} ${list.name}`;
  });

/** A Board with these Lists, added in this order. */
async function boardWith(...listNames: string[]) {
  const made = await ownedBoard(server);
  const lists: { id: number; name: string; position: number }[] = [];
  for (const name of listNames) lists.push((await made.browser.post(`${made.path}/lists`, { name })).body);
  return { ...made, lists, listPaths: lists.map((list) => `/api/lists/${list.id}`) };
}

const listGone = { status: 404, body: { error: "That list is no longer available" } };

describe("renaming and moving a List", () => {
  it("answers 200 with the renamed List, for any Member", async () => {
    const { browser: owner, path, lists, listPaths } = await boardWith("To do");
    const { browser } = await addedMember(server, owner, path);
    expect(await browser.patch(listPaths[0]!, { name: "Next" })).toMatchObject({
      status: 200,
      body: { id: lists[0]!.id, name: "Next", position: 0 },
    });
    expect(await names(owner, path)).toEqual(["0 Next"]);
  });

  it.each([
    [0, 2, ["0 B", "1 C", "2 A", "3 D"]],
    [3, 1, ["0 A", "1 D", "2 B", "3 C"]],
    [1, 1, ["0 A", "1 B", "2 C", "3 D"]],
    [1, 99, ["0 A", "1 C", "2 D", "3 B"]],
    [1, 1e12, ["0 A", "1 C", "2 D", "3 B"]],
  ])("moves the List at %i to position %i, and the others make room", async (from, position, expected) => {
    const { browser, path, listPaths } = await boardWith("A", "B", "C", "D");
    expect((await browser.patch(listPaths[from]!, { position })).status).toBe(200);
    expect(await names(browser, path)).toEqual(expected);
  });

  it("can rename and move at once", async () => {
    const { browser, path, listPaths } = await boardWith("A", "B");
    const answer = await browser.patch(listPaths[1]!, { name: "Z", position: 0 });
    expect(answer.body).toMatchObject({ name: "Z", position: 0 });
    expect(await names(browser, path)).toEqual(["0 Z", "1 A"]);
  });

  it.each([
    ["a negative position", { position: -1 }, "Position must be a whole number, 0 or more"],
    ["a fraction", { position: 0.5 }, "Position must be a whole number, 0 or more"],
    ["a position as text", { position: "1" }, "Position must be a whole number, 0 or more"],
    ["a null position", { position: null }, "Position must be a whole number, 0 or more"],
    ["a blank name", { name: "  " }, "Name can't be blank"],
    ["an over-long name", { name: "x".repeat(201) }, "Name can be at most 200 characters"],
    ["a good name with a bad position", { name: "Z", position: -1 }, "Position must be a whole number, 0 or more"],
    ["nothing to change", {}, "Give a name or a position"],
  ])("answers 400 for %s and changes nothing", async (_case, body, error) => {
    const { browser, path, listPaths } = await boardWith("A", "B");
    expect(await browser.patch(listPaths[1]!, body)).toMatchObject({ status: 400, body: { error } });
    expect(await names(browser, path)).toEqual(["0 A", "1 B"]);
  });
});

describe("deleting a List", () => {
  it("answers 204 and closes the gap", async () => {
    const { browser, path, listPaths } = await boardWith("A", "B", "C");
    expect((await browser.delete(listPaths[1]!)).status).toBe(204);
    expect(await names(browser, path)).toEqual(["0 A", "1 C"]);
  });

  it("goes with its Board", async () => {
    const { browser, path, listPaths } = await boardWith("A");
    expect((await browser.delete(path)).status).toBe(204);
    expect(await browser.patch(listPaths[0]!, { name: "Z" })).toMatchObject(listGone);
  });
});

describe("access", () => {
  it("answers 404 to a non-Member, even with a bad body, and changes nothing", async () => {
    const { browser: owner, path, listPaths } = await boardWith("A", "B");
    const { browser } = await signedUp(server);
    expect((await browser.post(`${path}/lists`, { name: "Mine" })).status).toBe(404);
    expect(await browser.patch(listPaths[0]!, { name: "Mine", position: 1 })).toMatchObject(listGone);
    expect(await browser.patch(listPaths[0]!, {})).toMatchObject(listGone);
    expect(await browser.delete(listPaths[0]!)).toMatchObject(listGone);
    expect(await names(owner, path)).toEqual(["0 A", "1 B"]);
  });

  it("answers 404 for a List that no longer exists", async () => {
    const { browser, listPaths } = await boardWith("A");
    await browser.delete(listPaths[0]!);
    expect(await browser.patch(listPaths[0]!, { position: 0 })).toMatchObject(listGone);
    expect(await browser.delete(listPaths[0]!)).toMatchObject(listGone);
  });

  it.each(["999999", "abc", "99999999999"])("answers 404 for the list id %s", async (id) => {
    const { browser } = await signedUp(server);
    expect(await browser.delete(`/api/lists/${id}`)).toMatchObject(listGone);
  });

  it.each([
    ["POST", "/api/boards/1/lists"],
    ["PATCH", "/api/lists/1"],
    ["DELETE", "/api/lists/1"],
  ])("without a session %s %s answers 401", async (method, path) => {
    expect((await server.client().request(method, path)).status).toBe(401);
  });
});

describe("simultaneous changes", () => {
  it("leave positions contiguous when Lists are added at once", async () => {
    const { browser, path } = await ownedBoard(server);
    const added = await Promise.all(Array.from({ length: 8 }, (_, i) => browser.post(`${path}/lists`, { name: `L${i}` })));
    expect(added.map((answer) => answer.status)).toEqual(Array(8).fill(201));
    const positions = (await browser.get(path)).body.lists.map((list: { position: number }) => list.position);
    expect(positions).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("leave positions contiguous when Lists are moved, added and deleted at once", async () => {
    for (let round = 0; round < 5; round++) {
      const { browser, path, listPaths } = await boardWith("A", "B", "C", "D", "E", "F");
      const answers = await Promise.all([
        browser.patch(listPaths[0]!, { position: 5 }),
        browser.delete(listPaths[1]!),
        browser.patch(listPaths[5]!, { position: 0 }),
        browser.post(`${path}/lists`, { name: "G" }),
        browser.delete(listPaths[3]!),
        browser.patch(listPaths[2]!, { position: 4 }),
      ]);
      expect(answers.map((answer) => answer.status)).toEqual([200, 204, 200, 201, 204, 200]);
      const positions = (await browser.get(path)).body.lists.map((list: { position: number }) => list.position);
      expect(positions).toEqual([0, 1, 2, 3, 4]);
    }
  });
});
