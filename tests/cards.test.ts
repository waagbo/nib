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

describe("moving a Card", () => {
  it.each([
    ["A", 2, ["B", "C", "A", "D"]],
    ["D", 1, ["A", "D", "B", "C"]],
    ["B", 1, ["A", "B", "C", "D"]],
    ["B", 99, ["A", "C", "D", "B"]],
    ["C", 1e20, ["A", "B", "D", "C"]],
  ])("within its List puts %s at position %d, and the others make room", async (title, position, expected) => {
    const { user, list, cards, shown, order } = await listWithCards("A", "B", "C", "D");
    const card = cards.find((each) => each.title === title)!;

    const moved = await user.request("POST", `/api/cards/${card.id}/move`, { listId: list.id, position });

    expect(moved.status).toBe(200);
    expect(moved.body).toEqual({ ...card, position: expected.indexOf(title) });
    expect(await order()).toEqual(expected);
    expect(await shown()).toContainEqual(moved.body);
  });

  /** Cards A, B and C in "To do", and these in "Done". */
  async function twoLists(...done: string[]) {
    const setup = await listWithCards("A", "B", "C");
    const { body: other } = await setup.user.request("POST", `${setup.path}/lists`, { name: "Done" });
    for (const title of done) await setup.user.request("POST", `/api/lists/${other.id}/cards`, { title });
    /** The titles in each List, after checking that positions count from 0 without gaps. */
    const orders = async () => {
      const lists: { cards: { title: string; position: number }[] }[] = (await setup.user.request("GET", setup.path)).body.lists;
      for (const { cards } of lists) expect(cards.map((card) => card.position)).toEqual(cards.map((_, index) => index));
      return lists.map((list) => list.cards.map((card) => card.title));
    };
    return { ...setup, other, orders };
  }

  it.each([
    [["D", "E"], "A", 0, ["B", "C"], ["A", "D", "E"]],
    [["D", "E"], "B", 1, ["A", "C"], ["D", "B", "E"]],
    [["D", "E"], "C", 2, ["A", "B"], ["D", "E", "C"]],
    [["D", "E"], "B", 99, ["A", "C"], ["D", "E", "B"]],
    [[], "B", 0, ["A", "C"], ["B"]],
    [[], "B", 5, ["A", "C"], ["B"]],
  ])("to another List holding %j puts %s at position %d", async (done, title, position, from, to) => {
    const { user, other, cards, orders } = await twoLists(...done);
    const card = cards.find((each) => each.title === title)!;

    const moved = await user.request("POST", `/api/cards/${card.id}/move`, { listId: other.id, position });

    expect(moved).toMatchObject({ status: 200 });
    expect(moved.body).toEqual({ ...card, listId: other.id, position: to.indexOf(title) });
    expect(await orders()).toEqual([from, to]);
  });
});

describe("a move that is refused", () => {
  async function card() {
    const setup = await listWithCards("A", "B");
    return { ...setup, url: `/api/cards/${setup.cards[0]!.id}/move` };
  }

  it.each([
    ["a negative position", { position: -1 }],
    ["a position that is not whole", { position: 0.5 }],
    ["a position that is not a number", { position: "1" }],
    ["no position", { position: undefined }],
    ["no List", { listId: undefined }],
    ["a List id sent as text", { listId: "1" }],
    ["a List id too large to be one", { listId: 2147483648 }],
  ])("answers 400 to %s, and changes nothing", async (_, wrong) => {
    const { user, list, url, order } = await card();

    const response = await user.request("POST", url, { listId: list.id, position: 1, ...wrong });

    expect(response).toMatchObject({ status: 400, body: error });
    expect(await order()).toEqual(["A", "B"]);
  });

  it("answers 400 for a List on another Board the requester can see, and 404 for one they cannot", async () => {
    const { user, url, order } = await card();
    const mine = (await user.request("POST", "/api/boards", { name: "Other" })).body;
    const { body: myList } = await user.request("POST", `/api/boards/${mine.id}/lists`, { name: "There" });
    const theirs = await listWithCards();

    const seen = await user.request("POST", url, { listId: myList.id, position: 0 });
    const unseen = await user.request("POST", url, { listId: theirs.list.id, position: 0 });
    const missing = await user.request("POST", url, { listId: 999999999, position: 0 });

    expect(seen).toMatchObject({ status: 400, body: error });
    expect(unseen).toMatchObject({ status: 404, body: error });
    expect(unseen.body).toEqual(missing.body);
    expect(await order()).toEqual(["A", "B"]);
    expect(await theirs.order()).toEqual([]);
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

describe("moves at the same time", () => {
  const titles = ["A", "B", "C", "D", "E", "F"];

  /** Six Cards in "To do", and an empty "Done". */
  async function twoLists() {
    const setup = await listWithCards(...titles);
    const { body: other } = await setup.user.request("POST", `${setup.path}/lists`, { name: "Done" });
    const move = (index: number, listId: number, position: number) =>
      setup.user.request("POST", `/api/cards/${setup.cards[index]!.id}/move`, { listId, position });
    /** Every title on the Board, after checking that each List counts from 0 without gaps. */
    const everywhere = async () => {
      const lists: { cards: { title: string; position: number }[] }[] = (await setup.user.request("GET", setup.path)).body.lists;
      for (const { cards } of lists) expect(cards.map((card) => card.position)).toEqual(cards.map((_, index) => index));
      return lists.flatMap((list) => list.cards.map((card) => card.title)).sort();
    };
    return { ...setup, other, move, everywhere };
  }

  it("leave no gaps or duplicates, within and between Lists, both ways", async () => {
    const { list, other, move, everywhere } = await twoLists();
    await move(0, other.id, 0);
    await move(1, other.id, 0);

    for (let round = 0; round < 5; round++) {
      const [here, there] = round % 2 ? [other.id, list.id] : [list.id, other.id];
      const responses = await Promise.all([
        move(0, here, 0),
        move(1, here, 2),
        move(2, there, 0),
        move(3, there, 1),
        move(4, here, 99),
        move(5, there, 99),
      ]);

      expect(responses.map((response) => response.status)).toEqual(titles.map(() => 200));
      expect(await everywhere()).toEqual(titles);
    }
  });

  it("leave no gaps or duplicates beside adding and deleting", async () => {
    const { user, add, cards, other, move, everywhere } = await twoLists();

    const responses = await Promise.all([
      move(1, other.id, 0),
      user.request("DELETE", `/api/cards/${cards[0]!.id}`),
      move(3, other.id, 0),
      user.request("POST", add, { title: "G" }),
      user.request("POST", `/api/lists/${other.id}/cards`, { title: "H" }),
      move(5, other.id, 1),
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 204, 200, 201, 201, 200]);
    expect(await everywhere()).toEqual(["B", "C", "D", "E", "F", "G", "H"]);
  });

  it("do not stop a Card being deleted while it is moved", async () => {
    const { user, cards, other, move, everywhere } = await twoLists();

    const responses = await Promise.all(
      cards.flatMap((card, index) => [move(index, other.id, 0), user.request("DELETE", `/api/cards/${card.id}`)]),
    );

    // The move answers 404 when the delete got there first. The delete always succeeds.
    expect(responses.filter((_, index) => index % 2).map((response) => response.status)).toEqual(titles.map(() => 204));
    expect(await everywhere()).toEqual([]);
  });

  it("answer 404, and keep the Card, when the List moved to is deleted", async () => {
    const { user, other, move, everywhere } = await twoLists();

    const [deleted, ...moves] = await Promise.all([
      user.request("DELETE", `/api/lists/${other.id}`),
      ...titles.map((_, index) => move(index, other.id, 0)),
    ]);

    expect(deleted.status).toBe(204);
    for (const response of moves) expect([200, 404]).toContain(response.status);
    // Those that got there before the delete went with the List.
    expect((await everywhere()).length).toBe(moves.filter((response) => response.status === 404).length);
  });
});

describe("an outsider, and a Card or List that does not exist", () => {
  it.each([
    ["POST", "list", { title: "Mine now" }],
    ["POST", "list", { title: "" }],
    ["PATCH", "card", { title: "Mine now" }],
    ["PATCH", "card", { dueDate: "never" }],
    ["DELETE", "card", undefined],
    ["POST", "move", { listId: 999999999, position: 0 }],
    ["POST", "move", {}],
  ])("get the same 404 from %s on a %s with %o", async (method, on, body) => {
    const { add, cards, order } = await listWithCards("A");
    const { user: outsider } = await signUp(server, "Eve");
    const target = (listPath: string, cardId: number) =>
      on === "list" ? listPath : `/api/cards/${cardId}${on === "move" ? "/move" : ""}`;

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
    ["POST", "/api/cards/1/move"],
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
