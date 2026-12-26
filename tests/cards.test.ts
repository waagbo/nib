import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBoard, signUp, start, visitor, type TestServer } from "./server.js";

let server: TestServer;
beforeAll(async () => {
  server = await start();
});
afterAll(() => server.close());

const error = { error: expect.any(String) };

/** A new Board, its Owner, a List on it and Cards with these titles in the List. */
async function listWithCards(...titles: string[]) {
  const { user, board, path } = await createBoard(server);
  const { body: list } = await user.request("POST", `${path}/lists`, { name: "To do" });
  const add = `/api/lists/${list.id}/cards`;
  const cards: { id: number; title: string }[] = [];
  for (const title of titles) cards.push((await user.request("POST", add, { title })).body);
  /** The Cards shown in the List, after checking that positions count from 0 without gaps. */
  const shown = async () => {
    const cards: { title: string; position: number }[] = (await user.request("GET", path)).body.lists[0].cards;
    expect(cards.map((card) => card.position)).toEqual(cards.map((_, index) => index));
    return cards;
  };
  const order = async () => (await shown()).map((card) => card.title);
  return { user, board, path, list, add, cards, shown, order };
}

describe("adding a Card", () => {
  it("places it last in its List", async () => {
    const { user, list, add, shown } = await listWithCards();

    const first = await user.request("POST", add, { title: "  Write the text  " });
    const second = await user.request("POST", add, { title: "Print", description: " A4\n", dueDate: "2027-03-01" });

    expect(first.status).toBe(201);
    expect(first.body).toEqual({
      id: expect.any(Number),
      listId: list.id,
      title: "Write the text",
      description: "",
      dueDate: null,
      assigneeId: null,
      position: 0,
    });
    expect(second.body).toMatchObject({ title: "Print", description: " A4\n", dueDate: "2027-03-01", position: 1 });
    expect(await shown()).toEqual([first.body, second.body]);
  });
});

describe("editing a Card", () => {
  async function card() {
    const setup = await listWithCards();
    const input = { title: "Print", description: "A4", dueDate: "2027-03-01" };
    const { body } = await setup.user.request("POST", setup.add, input);
    return { ...setup, card: body, url: `/api/cards/${body.id}` };
  }

  it.each([
    [{ title: " Print twice " }, { title: "Print twice" }],
    [{ description: "" }, { description: "" }],
    [{ dueDate: "2028-02-29" }, { dueDate: "2028-02-29" }],
    [{ dueDate: null }, { dueDate: null }],
    [{ title: "Post", description: "A5", dueDate: "2027-04-02" }, { title: "Post", description: "A5", dueDate: "2027-04-02" }],
  ])("with %o changes only what was sent", async (body, changes) => {
    const { user, card: before, url, shown } = await card();

    const response = await user.request("PATCH", url, body);

    expect(response).toMatchObject({ status: 200 });
    expect(response.body).toEqual({ ...before, ...changes });
    expect(await shown()).toEqual([{ ...before, ...changes }]);
  });

  it("keeps a colleague's change to another field", async () => {
    const { user, url, shown } = await card();

    await Promise.all([user.request("PATCH", url, { title: "Post" }), user.request("PATCH", url, { description: "A5" })]);

    expect(await shown()).toMatchObject([{ title: "Post", description: "A5", dueDate: "2027-03-01" }]);
  });
});

describe("deleting a Card", () => {
  it.each([
    ["A", ["B", "C"]],
    ["B", ["A", "C"]],
    ["C", ["A", "B"]],
  ])("removes %s and closes the gap", async (title, expected) => {
    const { user, cards, order } = await listWithCards("A", "B", "C");

    const deleted = await user.request("DELETE", `/api/cards/${cards.find((card) => card.title === title)!.id}`);

    expect(deleted.status).toBe(204);
    expect(await order()).toEqual(expected);
  });

  it.each(["List", "Board"])("happens when its %s is deleted", async (what) => {
    const { user, path, list, cards } = await listWithCards("A");

    expect((await user.request("DELETE", what === "List" ? `/api/lists/${list.id}` : path)).status).toBe(204);
    expect((await user.request("PATCH", `/api/cards/${cards[0]!.id}`, { title: "Z" })).status).toBe(404);
  });
});

describe("requests at the same time", () => {
  it("add every Card, each with a place of its own", async () => {
    const titles = ["A", "B", "C", "D", "E", "F"];
    const { user, add, order } = await listWithCards();

    const added = await Promise.all(titles.map((title) => user.request("POST", add, { title })));

    expect(added.map((response) => response.status)).toEqual(titles.map(() => 201));
    expect((await order()).sort()).toEqual(titles);
  });

  it("leave no gaps or duplicates when adding and deleting", async () => {
    const { user, add, cards, order } = await listWithCards("A", "B", "C", "D");

    const responses = await Promise.all([
      user.request("DELETE", `/api/cards/${cards[0]!.id}`),
      user.request("POST", add, { title: "E" }),
      user.request("DELETE", `/api/cards/${cards[2]!.id}`),
      user.request("POST", add, { title: "F" }),
    ]);

    expect(responses.map((response) => response.status)).toEqual([204, 201, 204, 201]);
    expect((await order()).sort()).toEqual(["B", "D", "E", "F"]);
  });
});

describe("an outsider, and a Card or List that does not exist", () => {
  it.each([
    ["POST", "list", { title: "Mine now" }],
    ["POST", "list", { title: "" }],
    ["PATCH", "card", { title: "Mine now" }],
    ["PATCH", "card", { dueDate: "never" }],
    ["DELETE", "card", undefined],
  ])("get the same 404 from %s on a %s with %o", async (method, on, body) => {
    const { add, cards, order } = await listWithCards("A");
    const { user: outsider } = await signUp(server, "Eve");
    const target = (listPath: string, cardId: number) => (on === "list" ? listPath : `/api/cards/${cardId}`);

    const response = await outsider.request(method, target(add, cards[0]!.id), body);
    const missing = await outsider.request(method, target("/api/lists/999999999/cards", 999999999), body);

    expect(response).toMatchObject({ status: 404, body: error });
    expect(response.body).toEqual(missing.body);
    expect(await order()).toEqual(["A"]);
  });

  it("include a Card already deleted", async () => {
    const { user, cards } = await listWithCards("A");
    const card = `/api/cards/${cards[0]!.id}`;
    await user.request("DELETE", card);

    expect(await user.request("DELETE", card)).toMatchObject({ status: 404, body: error });
    expect(await user.request("PATCH", card, { title: "Z" })).toMatchObject({ status: 404, body: error });
  });
});

describe("a Member who is not the Owner", () => {
  it("can add, edit and delete Cards", async () => {
    const { user: owner, path, add, order } = await listWithCards();
    const { user: member, body: bob } = await signUp(server, "Bob");
    await owner.request("POST", `${path}/members`, { email: bob.email });

    const added = await member.request("POST", add, { title: "A" });
    const card = `/api/cards/${added.body.id}`;
    expect(added.status).toBe(201);
    expect((await member.request("PATCH", card, { title: "B" })).status).toBe(200);
    expect(await order()).toEqual(["B"]);
    expect((await member.request("DELETE", card)).status).toBe(204);
    expect(await order()).toEqual([]);
  });
});

describe("the card routes", () => {
  it.each([
    ["POST", "/api/lists/1/cards"],
    ["PATCH", "/api/cards/1"],
    ["DELETE", "/api/cards/1"],
  ])("answer 401 to %s %s without a login", async (method, path) => {
    expect(await visitor(server).request(method, path)).toMatchObject({ status: 401, body: error });
  });

  it.each([
    ["a blank title", { title: "   " }],
    ["a title of 201 characters", { title: "a".repeat(201) }],
    ["a title that is not text", { title: 7 }],
    ["a description of 10001 characters", { title: "Z", description: "a".repeat(10_001) }],
    ["a description that is not text", { title: "Z", description: null }],
    ["a due date that is no day", { title: "Z", dueDate: "2027-02-29" }],
    ["a due date with a time", { title: "Z", dueDate: "2027-03-01T12:00:00Z" }],
    ["a due date in year 0", { title: "Z", dueDate: "0000-01-01" }],
    ["an empty due date", { title: "Z", dueDate: "" }],
    ["a due date that is not text", { title: "Z", dueDate: 20270301 }],
  ])("answer 400 to %s", async (_, body) => {
    const { user, add, cards, order } = await listWithCards("A");

    expect(await user.request("POST", add, body)).toMatchObject({ status: 400, body: error });
    expect(await user.request("PATCH", `/api/cards/${cards[0]!.id}`, body)).toMatchObject({ status: 400, body: error });
    expect(await order()).toEqual(["A"]);
  });

  it("answer 400 to a new Card without a title, and to an edit with nothing to change", async () => {
    const { user, add, cards } = await listWithCards("A");

    expect(await user.request("POST", add, { description: "?" })).toMatchObject({ status: 400, body: error });
    expect(await user.request("PATCH", `/api/cards/${cards[0]!.id}`, {})).toMatchObject({ status: 400, body: error });
  });

  it("take the longest title and description", async () => {
    const { user, add } = await listWithCards();

    const added = await user.request("POST", add, { title: "a".repeat(200), description: "b".repeat(10_000) });

    expect(added.status).toBe(201);
  });
});

describe("assigning a Card", () => {
  /** A List on a Board with its Owner, Ada, and one other Member, Bob. */
  async function shared() {
    const setup = await listWithCards();
    const { body: ada } = await setup.user.request("GET", "/api/me");
    const { user: member, body: bob } = await signUp(server, "Bob");
    await setup.user.request("POST", `${setup.path}/members`, { email: bob.email });
    return { ...setup, ada, member, bob };
  }

  it.each(["ada", "bob"] as const)("gives it to a Member (%s) when it is added", async (who) => {
    const setup = await shared();

    const added = await setup.user.request("POST", setup.add, { title: "Print", assigneeId: setup[who].id });

    expect(added).toMatchObject({ status: 201, body: { assigneeId: setup[who].id } });
    expect(await setup.shown()).toEqual([added.body]);
  });

  it("can be changed and cleared, and stays when other fields are edited", async () => {
    const { user, member, add, ada, bob, shown } = await shared();
    const { body: card } = await user.request("POST", add, { title: "Print" });
    const url = `/api/cards/${card.id}`;

    for (const [body, assigneeId] of [
      [{ assigneeId: bob.id }, bob.id],
      [{ title: "Post" }, bob.id],
      [{ assigneeId: ada.id }, ada.id],
      [{ assigneeId: null }, null],
    ] as const) {
      expect(await member.request("PATCH", url, body)).toMatchObject({ status: 200, body: { assigneeId } });
      expect(await shown()).toMatchObject([{ assigneeId }]);
    }
  });

  it.each([
    ["a User who is not a Member", "eve"],
    ["nobody's id", 999999999],
    ["an id too large to be one", 2147483648],
    ["an id that is not a whole number", 1.5],
    ["an id sent as text", "text"],
  ])("answers 400 to %s, and changes nothing", async (_, who) => {
    const { user, add, bob, shown } = await shared();
    const { body: eve } = await signUp(server, "Eve");
    const assigneeId = who === "eve" ? eve.id : who === "text" ? String(bob.id) : who;
    const { body: card } = await user.request("POST", add, { title: "Print", assigneeId: bob.id });

    const added = await user.request("POST", add, { title: "Post", assigneeId });
    const changed = await user.request("PATCH", `/api/cards/${card.id}`, { title: "Post", assigneeId });

    expect(added).toMatchObject({ status: 400, body: error });
    expect(changed).toMatchObject({ status: 400, body: error });
    expect(await shown()).toEqual([card]);
  });
});
