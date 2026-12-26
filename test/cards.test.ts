import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startServer } from "../src/server/server.js";
import { addedMember, Client, emptyDatabase, ownedBoard, signedUp, testServer } from "./support.js";

let server: Awaited<ReturnType<typeof testServer>>;
beforeAll(async () => {
  server = await testServer();
});
afterAll(() => server.close());

/** A Board with one List, and the browser of its Owner. */
async function boardWithList() {
  const made = await ownedBoard(server);
  const { body: list } = await made.browser.post(`${made.path}/lists`, { name: "To do" });
  return { ...made, list, listPath: `/api/lists/${list.id}`, cardsPath: `/api/lists/${list.id}/cards` };
}

describe("adding a Card", () => {
  it("answers 201 with the Card, placed last, and the Board shows each List's Cards in order", async () => {
    const { browser, path, list, cardsPath } = await boardWithList();
    const { body: other } = await browser.post(`${path}/lists`, { name: "Doing" });
    const first = await browser.post(cardsPath, { title: "Write copy" });
    expect(first.status).toBe(201);
    expect(first.body).toEqual({
      id: expect.any(Number),
      listId: list.id,
      title: "Write copy",
      description: "",
      dueDate: null,
      assigneeId: null,
      position: 0,
    });
    const second = await browser.post(cardsPath, { title: "Ship", description: "one\ntwo\n\n  three" });
    expect(second.body).toMatchObject({ position: 1, description: "one\ntwo\n\n  three" });
    const elsewhere = await browser.post(`/api/lists/${other.id}/cards`, { title: "Plan" });
    expect(elsewhere.body.position).toBe(0);
    const lists = (await browser.get(path)).body.lists;
    expect(lists[0].cards).toEqual([first.body, second.body]);
    expect(lists[1].cards).toEqual([elsewhere.body]);
  });

  it("answers 400 for a blank or over-long title, or a description that isn't text of at most 10,000 characters", async () => {
    const { browser, path, cardsPath } = await boardWithList();
    for (const body of [
      {},
      { title: " " },
      { title: "x".repeat(201) },
      { title: "A", description: "x".repeat(10_001) },
      { title: "A", description: 5 },
      { title: "A", description: null },
      { title: "A", description: "a\u0000b" },
    ]) {
      const answer = await browser.post(cardsPath, body);
      expect(answer).toMatchObject({ status: 400, body: { error: expect.any(String) } });
    }
    expect((await browser.get(path)).body.lists[0].cards).toEqual([]);
    // Characters, not UTF-16 units.
    const longest = { title: "😀".repeat(200), description: "😀".repeat(10_000) };
    expect(await browser.post(cardsPath, longest)).toMatchObject({ status: 201, body: longest });
  });
});

/** A List holding Cards with these titles, added in this order. */
async function listWith(...titles: string[]) {
  const made = await boardWithList();
  const cards: { id: number }[] = [];
  for (const title of titles) cards.push((await made.browser.post(made.cardsPath, { title })).body);
  return { ...made, cards, cardPaths: cards.map((card) => `/api/cards/${card.id}`) };
}

const cardsOn = async (browser: Client, path: string) => (await browser.get(path)).body.lists[0].cards;

describe("editing a Card", () => {
  it("answers 200 with the Card, changing only what was given, for any Member", async () => {
    const { browser: owner, path, cards, cardPaths } = await listWith("A", "B");
    const { browser } = await addedMember(server, owner, path);
    const described = await browser.patch(cardPaths[1]!, { description: "line one\nline two" });
    expect(described).toMatchObject({ status: 200, body: { ...cards[1], description: "line one\nline two" } });
    const renamed = await browser.patch(cardPaths[1]!, { title: "B2" });
    expect(renamed.body).toEqual({ ...described.body, title: "B2" });
    const cleared = await browser.patch(cardPaths[1]!, { title: "B3", description: "" });
    expect(cleared.body).toMatchObject({ title: "B3", description: "", position: 1 });
    expect(await cardsOn(owner, path)).toEqual([cards[0], cleared.body]);
  });

  it("answers 400 for invalid or missing fields, and changes nothing", async () => {
    const { browser, path, cards, cardPaths } = await listWith("A");
    for (const body of [
      {},
      { title: " " },
      { title: null },
      { title: "x".repeat(201) },
      { description: null },
      { title: "B", description: "x".repeat(10_001) },
    ]) {
      expect((await browser.patch(cardPaths[0]!, body)).status).toBe(400);
    }
    expect(await cardsOn(browser, path)).toEqual(cards);
  });
});

const titles = async (browser: Client, path: string) =>
  (await cardsOn(browser, path)).map((card: { title: string; position: number }) => `${card.position} ${card.title}`);

const cardGone = { status: 404, body: { error: "That card is no longer available" } };
const listGone = { status: 404, body: { error: "That list is no longer available" } };

describe("a due date", () => {
  it("can be given when adding, changed, kept by other edits and cleared", async () => {
    const { browser, path, cardsPath } = await boardWithList();
    const added = await browser.post(cardsPath, { title: "Ship", dueDate: "2027-03-01" });
    expect(added).toMatchObject({ status: 201, body: { dueDate: "2027-03-01" } });
    const cardPath = `/api/cards/${added.body.id}`;
    const changed = await browser.patch(cardPath, { dueDate: "2028-02-29" });
    expect(changed).toMatchObject({ status: 200, body: { title: "Ship", dueDate: "2028-02-29" } });
    expect((await browser.patch(cardPath, { title: "Ship it" })).body.dueDate).toBe("2028-02-29");
    expect(await cardsOn(browser, path)).toMatchObject([{ dueDate: "2028-02-29" }]);
    expect((await browser.patch(cardPath, { dueDate: null })).body).toMatchObject({ title: "Ship it", dueDate: null });
    expect(await cardsOn(browser, path)).toMatchObject([{ dueDate: null }]);
    expect((await browser.post(cardsPath, { title: "Later", dueDate: null })).body.dueDate).toBeNull();
  });

  it("answers 400 when it isn't a calendar date, and changes nothing", async () => {
    const { browser, path, cardsPath, cards, cardPaths } = await listWith("A");
    for (const dueDate of [
      "",
      "tomorrow",
      "2027-3-1",
      "01.03.2027",
      "2027-02-29",
      "2027-13-01",
      "2027-03-01T00:00:00Z",
      "0000-01-01",
      "10000-01-01",
      20270301,
      ["2027-03-01"],
    ]) {
      const error = "Due date must be a date such as 2027-03-01, or null";
      expect(await browser.patch(cardPaths[0]!, { dueDate })).toMatchObject({ status: 400, body: { error } });
      expect(await browser.post(cardsPath, { title: "B", dueDate })).toMatchObject({ status: 400, body: { error } });
    }
    expect(await cardsOn(browser, path)).toEqual(cards);
  });

  // Far ahead of and far behind UTC, where a date turned into a moment and back changes day.
  it.each(["Pacific/Kiritimati", "Pacific/Pago_Pago"])("comes back unchanged with everything in %s", async (zone) => {
    const database = await emptyDatabase();
    const url = new URL(database.url);
    url.searchParams.set("options", `${url.searchParams.get("options")} -c TimeZone=${zone} -c DateStyle=German`);
    const before = process.env.TZ;
    process.env.TZ = zone;
    const elsewhere = await startServer({ databaseUrl: url.toString(), port: 0 });
    try {
      const browser = new Client(elsewhere.url);
      await browser.post("/api/signup", { name: "Traveller", email: "t@example.com", password: "correct horse" });
      const { body: board } = await browser.post("/api/boards", { name: "Trip" });
      const { body: list } = await browser.post(`/api/boards/${board.id}/lists`, { name: "To do" });
      const added = await browser.post(`/api/lists/${list.id}/cards`, { title: "A", dueDate: "2027-03-01" });
      expect(added.body.dueDate).toBe("2027-03-01");
      const changed = await browser.patch(`/api/cards/${added.body.id}`, { dueDate: "2027-12-31" });
      expect(changed.body.dueDate).toBe("2027-12-31");
      expect((await browser.get(`/api/boards/${board.id}`)).body.lists[0].cards[0].dueDate).toBe("2027-12-31");
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
      await elsewhere.close();
      await database.drop();
    }
  });
});

describe("an Assignee", () => {
  it("can be any Member, given when adding, changed, kept by other edits and cleared", async () => {
    const { browser: owner, user: ownerUser, path, cardsPath } = await boardWithList();
    const { browser, user } = await addedMember(server, owner, path);
    const added = await browser.post(cardsPath, { title: "Ship", assigneeId: ownerUser.id });
    expect(added).toMatchObject({ status: 201, body: { assigneeId: ownerUser.id } });
    const cardPath = `/api/cards/${added.body.id}`;
    const changed = await owner.patch(cardPath, { assigneeId: user.id });
    expect(changed).toMatchObject({ status: 200, body: { title: "Ship", assigneeId: user.id } });
    expect((await owner.patch(cardPath, { dueDate: "2027-03-01" })).body.assigneeId).toBe(user.id);
    expect(await cardsOn(owner, path)).toMatchObject([{ assigneeId: user.id, dueDate: "2027-03-01" }]);
    const cleared = await owner.patch(cardPath, { assigneeId: null });
    expect(cleared.body).toMatchObject({ assigneeId: null, dueDate: "2027-03-01" });
    expect((await owner.post(cardsPath, { title: "Later", assigneeId: null })).body.assigneeId).toBeNull();
  });

  it("answers 400 for anyone who isn't a Member of the Board, and changes nothing", async () => {
    const { browser, path, cardsPath, cards, cardPaths } = await listWith("A");
    // A Member of a Board of their own, but not of this one.
    const { user: stranger } = await ownedBoard(server);
    for (const assigneeId of [stranger.id, 999999, 0, -1, 1.5, 2 ** 31, String(stranger.id), "", [1], true]) {
      const error = "The Assignee must be a Member of this board";
      const body = { title: "B", assigneeId };
      expect(await browser.patch(cardPaths[0]!, body)).toMatchObject({ status: 400, body: { error } });
      expect(await browser.post(cardsPath, body)).toMatchObject({ status: 400, body: { error } });
    }
    expect(await cardsOn(browser, path)).toEqual(cards);
  });
});

describe("deleting", () => {
  it("a Card answers 204 and closes the gap", async () => {
    const { browser, path, cardPaths } = await listWith("A", "B", "C");
    expect((await browser.delete(cardPaths[1]!)).status).toBe(204);
    expect(await titles(browser, path)).toEqual(["0 A", "1 C"]);
  });

  it.each(["List", "Board"])("a %s removes its Cards", async (what) => {
    const { browser, path, listPath, cardPaths } = await listWith("A");
    expect((await browser.delete(what === "List" ? listPath : path)).status).toBe(204);
    expect(await browser.patch(cardPaths[0]!, { title: "Z" })).toMatchObject(cardGone);
    expect(await browser.delete(cardPaths[0]!)).toMatchObject(cardGone);
  });
});

describe("access", () => {
  it("answers 404 to a non-Member, even with a bad body, and changes nothing", async () => {
    const { browser: owner, path, cards, cardsPath, cardPaths } = await listWith("A");
    const { browser } = await signedUp(server);
    expect(await browser.post(cardsPath, { title: "Mine" })).toMatchObject(listGone);
    expect(await browser.post(cardsPath, {})).toMatchObject(listGone);
    expect(await browser.patch(cardPaths[0]!, { title: "Mine" })).toMatchObject(cardGone);
    expect(await browser.patch(cardPaths[0]!, {})).toMatchObject(cardGone);
    expect(await browser.delete(cardPaths[0]!)).toMatchObject(cardGone);
    expect(await cardsOn(owner, path)).toEqual(cards);
  });

  it("answers 404 for a Card or List that no longer exists", async () => {
    const { browser, listPath, cardsPath, cardPaths } = await listWith("A");
    await browser.delete(cardPaths[0]!);
    expect(await browser.patch(cardPaths[0]!, { title: "Z" })).toMatchObject(cardGone);
    expect(await browser.delete(cardPaths[0]!)).toMatchObject(cardGone);
    await browser.delete(listPath);
    expect(await browser.post(cardsPath, { title: "Z" })).toMatchObject(listGone);
  });

  it.each(["999999", "abc", "99999999999"])("answers 404 for the card id %s", async (id) => {
    const { browser } = await signedUp(server);
    expect(await browser.delete(`/api/cards/${id}`)).toMatchObject(cardGone);
  });

  it.each([
    ["POST", "/api/lists/1/cards"],
    ["PATCH", "/api/cards/1"],
    ["DELETE", "/api/cards/1"],
  ])("without a session %s %s answers 401", async (method, path) => {
    expect((await server.client().request(method, path)).status).toBe(401);
  });
});

describe("simultaneous changes", () => {
  it("leave positions contiguous when Cards are added and deleted at once", async () => {
    const { browser, path, cardsPath, cardPaths } = await listWith("A", "B", "C", "D");
    const answers = await Promise.all([
      browser.delete(cardPaths[0]!),
      browser.post(cardsPath, { title: "E" }),
      browser.delete(cardPaths[2]!),
      browser.post(cardsPath, { title: "F" }),
      browser.post(cardsPath, { title: "G" }),
    ]);
    expect(answers.map((answer) => answer.status)).toEqual([204, 201, 204, 201, 201]);
    const positions = (await cardsOn(browser, path)).map((card: { position: number }) => card.position);
    expect(positions).toEqual([0, 1, 2, 3, 4]);
  });
});
