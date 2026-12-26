import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { apiClient } from "../support/client.js";
import { boardWithPeople } from "../support/people.js";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(() => server?.close());

interface Card {
  id: number;
  title: string;
  position: number;
}

/** A Board with people and Lists of these names. */
async function boardWithLists(...names: string[]) {
  const people = await boardWithPeople(server);
  const lists: number[] = [];
  for (const name of names) lists.push((await people.owner.post(`${people.path}/lists`, { name })).body.id);
  return { ...people, lists };
}

type Setup = Awaited<ReturnType<typeof boardWithLists>>;

/** Adds Cards with these titles to the List, in order. */
async function addCards({ owner }: Setup, listId: number, ...titles: string[]) {
  const cards: Card[] = [];
  for (const title of titles) cards.push((await owner.post(`/api/lists/${listId}/cards`, { title })).body);
  return cards;
}

/** The Cards of each of the Board's Lists, as the Board answers them. */
async function cardsOn({ owner, path }: Setup): Promise<Card[][]> {
  return (await owner.get(path)).body.lists.map((list: { cards: Card[] }) => list.cards);
}

/** The titles and positions of the Cards in each List. */
async function titlesOn(setup: Setup) {
  return (await cardsOn(setup)).map((cards) => cards.map(({ title, position }) => [title, position]));
}

describe("adding a Card", () => {
  test.each(["owner", "member"] as const)("by the %s, with just a title, places it last", async (who) => {
    const setup = await boardWithLists("To do", "Doing");
    const [todo, doing] = setup.lists;
    await addCards(setup, todo!, "First");
    await addCards(setup, doing!, "Elsewhere");

    const added = await setup[who].post(`/api/lists/${todo}/cards`, { title: "  Second " });

    expect(added.status).toBe(201);
    expect(added.body).toEqual({
      id: expect.any(Number),
      listId: todo,
      title: "Second",
      description: "",
      dueDate: null,
      assigneeId: null,
      position: 1,
    });
    expect((await cardsOn(setup))[0]![1]).toEqual(added.body);
    expect(await titlesOn(setup)).toEqual([[["First", 0], ["Second", 1]], [["Elsewhere", 0]]]);
  });

  test("can give the other fields too", async () => {
    const setup = await boardWithLists("To do");
    const fields = { title: "Plan", description: "  Step one\nStep two ", dueDate: "2027-03-01" };

    const added = await setup.member.post(`/api/lists/${setup.lists[0]}/cards`, fields);

    expect(added.status).toBe(201);
    expect(added.body).toMatchObject(fields);
    expect((await cardsOn(setup))[0]).toEqual([added.body]);
  });

  test("at the same moment as others leaves no duplicate or missing positions", async () => {
    const setup = await boardWithLists("To do");

    const answers = await Promise.all(
      Array.from({ length: 10 }, (_, n) => setup.owner.post(`/api/lists/${setup.lists[0]}/cards`, { title: `${n}` })),
    );

    expect(answers.map((answer) => answer.status)).toEqual(Array(10).fill(201));
    expect((await cardsOn(setup))[0]!.map((card) => card.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  test.each([
    ["a blank title", { title: "  " }, "Enter a title for the card"],
    ["no title", {}, "Enter a title for the card"],
    ["a description that is not text", { title: "A", description: 1 }, "The description must be text"],
    ["a due date that does not exist", { title: "A", dueDate: "2027-02-30" }, "The due date must be a date such as 2027-03-01, or null"],
  ])("answers 400 for %s", async (_case, body, error) => {
    const setup = await boardWithLists("To do");

    const response = await setup.member.post(`/api/lists/${setup.lists[0]}/cards`, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error });
    expect(await titlesOn(setup)).toEqual([[]]);
  });
});

/** A List with one Card that has every field filled in. */
async function oneCard() {
  const setup = await boardWithLists("To do");
  const card = (
    await setup.owner.post(`/api/lists/${setup.lists[0]}/cards`, {
      title: "Plan",
      description: "Steps",
      dueDate: "2027-03-01",
    })
  ).body;
  return { ...setup, card, cardPath: `/api/cards/${card.id}` };
}

describe("editing a Card", () => {
  test.each([
    ["the title", { title: " New " }, { title: "New" }],
    ["the description", { description: "  More\n" }, { description: "  More\n" }],
    ["the description to nothing", { description: "" }, { description: "" }],
    ["the Due date", { dueDate: "2028-02-29" }, { dueDate: "2028-02-29" }],
    ["the Due date to none", { dueDate: null }, { dueDate: null }],
    ["several fields", { title: "A", dueDate: null }, { title: "A", dueDate: null }],
  ])("changes %s and nothing else", async (_case, body, changed) => {
    const setup = await oneCard();

    const response = await setup.member.patch(setup.cardPath, body);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...setup.card, ...changed });
    expect((await cardsOn(setup))[0]).toEqual([response.body]);
  });

  test.each([
    ["a blank title", { title: " " }, "Enter a title for the card"],
    ["a title of null", { title: null }, "Enter a title for the card"],
    ["a description of null", { description: null }, "The description must be text"],
    ["a good title with a blank one's description", { title: "", description: "x" }, "Enter a title for the card"],
    ["nothing to change", {}, "Give something to change"],
    ...["", "2027-13-01", "2027-02-29", "0000-01-01", "2027-3-1", "2027-03-01T00:00:00Z", 20270301].map(
      (dueDate): [string, object, string] => [
        `the Due date ${JSON.stringify(dueDate)}`,
        { dueDate },
        "The due date must be a date such as 2027-03-01, or null",
      ],
    ),
  ])("answers 400 for %s, changing nothing", async (_case, body, error) => {
    const setup = await oneCard();

    const response = await setup.owner.patch(setup.cardPath, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error });
    expect((await cardsOn(setup))[0]).toEqual([setup.card]);
  });
});

test.each(["Pacific/Kiritimati", "Pacific/Pago_Pago"])(
  "a Due date does not shift by a day when the server and database are in %s",
  async (zone) => {
    const before = { TZ: process.env.TZ, PGTZ: process.env.PGTZ };
    Object.assign(process.env, { TZ: zone, PGTZ: zone });
    const zoned = await startTestServer();
    try {
      const people = await boardWithPeople(zoned);
      const list = (await people.owner.post(`${people.path}/lists`, { name: "A" })).body;

      const added = await people.owner.post(`/api/lists/${list.id}/cards`, { title: "A", dueDate: "2027-03-01" });

      expect(added.body.dueDate).toBe("2027-03-01");
      expect((await people.owner.get(people.path)).body.lists[0].cards[0].dueDate).toBe("2027-03-01");
    } finally {
      for (const [name, value] of Object.entries(before)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      await zoned.close();
    }
  },
);

describe("deleting a Card", () => {
  test.each(["owner", "member"] as const)("is allowed for the %s and closes the gap", async (who) => {
    const setup = await boardWithLists("To do", "Doing");
    const [todo, doing] = setup.lists;
    const [, b] = await addCards(setup, todo!, "A", "B", "C");
    await addCards(setup, doing!, "D", "E", "F");

    const deleted = await setup[who].delete(`/api/cards/${b!.id}`);

    expect(deleted.status).toBe(204);
    expect(await titlesOn(setup)).toEqual([
      [["A", 0], ["C", 1]],
      [["D", 0], ["E", 1], ["F", 2]],
    ]);
  });

  test("at the same moment as other deletes and adds leaves no duplicate or missing positions", async () => {
    const setup = await boardWithLists("To do");
    const [list] = setup.lists;
    const cards = await addCards(setup, list!, "A", "B", "C", "D", "E");

    const answers = await Promise.all([
      setup.owner.delete(`/api/cards/${cards[1]!.id}`),
      setup.member.delete(`/api/cards/${cards[0]!.id}`),
      setup.owner.post(`/api/lists/${list}/cards`, { title: "F" }),
      setup.owner.delete(`/api/cards/${cards[3]!.id}`),
    ]);

    expect(answers.map((answer) => answer.status)).toEqual([204, 204, 201, 204]);
    const after = (await cardsOn(setup))[0]!;
    expect(after.map((card) => card.position)).toEqual([0, 1, 2]);
    expect(after.map((card) => card.title).sort()).toEqual(["C", "E", "F"]);
  });

  test("twice answers 404 the second time", async () => {
    const { owner, cardPath } = await oneCard();
    await owner.delete(cardPath);

    const again = await owner.delete(cardPath);

    expect(again.status).toBe(404);
    expect(again.body).toEqual({ error: "Card not found" });
  });

  test("happens to every Card of a deleted List", async () => {
    const setup = await oneCard();

    expect((await setup.member.delete(`/api/lists/${setup.lists[0]}`)).status).toBe(204);

    expect((await setup.owner.patch(setup.cardPath, { title: "Gone" })).status).toBe(404);
  });

  test("along with its Board works", async () => {
    const { owner, path } = await oneCard();

    expect((await owner.delete(path)).status).toBe(204);
  });
});

describe("Cards are hidden from others", () => {
  type Client = ReturnType<typeof apiClient>;
  type Target = { listPath: string; cardPath: string };
  const requests: [string, string, (client: Client, target: Target) => ReturnType<Client["get"]>][] = [
    ["adding", "List not found", (client, { listPath }) => client.post(`${listPath}/cards`, { title: "Mine" })],
    ["adding with no title", "List not found", (client, { listPath }) => client.post(`${listPath}/cards`, {})],
    ["editing", "Card not found", (client, { cardPath }) => client.patch(cardPath, { title: "Mine" })],
    ["editing to nonsense", "Card not found", (client, { cardPath }) => client.patch(cardPath, { title: "" })],
    ["deleting", "Card not found", (client, { cardPath }) => client.delete(cardPath)],
    ["moving", "Card not found", (client, { cardPath }) => client.post(`${cardPath}/move`, { listId: 1, position: 0 })],
    ["moving to nonsense", "Card not found", (client, { cardPath }) => client.post(`${cardPath}/move`, {})],
  ];

  async function target() {
    const setup = await oneCard();
    return { setup, listPath: `/api/lists/${setup.lists[0]}`, cardPath: setup.cardPath };
  }

  test.each(requests)("%s answers 404 to a non-Member", async (_case, error, send) => {
    const { setup, ...paths } = await target();

    const response = await send(setup.outsider, paths);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error });
    expect(await send(setup.outsider, { listPath: "/api/lists/999999", cardPath: "/api/cards/999999" })).toEqual(
      response,
    );
    expect((await cardsOn(setup))[0]).toEqual([setup.card]);
  });

  test.each(requests)("%s answers 401 to a visitor", async (_case, _error, send) => {
    const paths = await target();

    expect((await send(apiClient(() => server.url), paths)).status).toBe(401);
  });

  test.each(["abc", "1.5", "-1", "99999999999999999999"])("the address of Card %s answers 404", async (id) => {
    const { owner } = await boardWithPeople(server);

    const response = await owner.delete(`/api/cards/${id}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Card not found" });
  });
});

test("a restart keeps Cards as they were", async () => {
  const setup = await oneCard();

  await server.restart();

  expect((await cardsOn(setup))[0]).toEqual([setup.card]);
});

describe("assigning a Card", () => {
  test.each(["owner", "member"] as const)("to the %s, then to nobody, is kept", async (who) => {
    const setup = await oneCard();
    const assigneeId = setup[who].user.id;

    const assigned = await setup.member.patch(setup.cardPath, { assigneeId });

    expect(assigned.status).toBe(200);
    expect(assigned.body).toEqual({ ...setup.card, assigneeId });
    expect((await cardsOn(setup))[0]).toEqual([assigned.body]);

    const freed = await setup.owner.patch(setup.cardPath, { assigneeId: null });

    expect(freed.body).toEqual(setup.card);
    expect((await cardsOn(setup))[0]).toEqual([setup.card]);
  });

  test("can be done as the Card is added", async () => {
    const setup = await boardWithLists("To do");

    const added = await setup.owner.post(`/api/lists/${setup.lists[0]}/cards`, {
      title: "Plan",
      assigneeId: setup.member.user.id,
    });

    expect(added.status).toBe(201);
    expect(added.body.assigneeId).toBe(setup.member.user.id);
    expect((await cardsOn(setup))[0]).toEqual([added.body]);
  });

  const notMembers: [string, (setup: Setup) => unknown][] = [
    ["a User who is not a Member", ({ outsider }) => outsider.user.id],
    ["no User", () => 999999],
    ["a number too large to be anyone", () => 1e20],
    ["a fraction", ({ member }) => member.user.id + 0.5],
    ["an id written as text", ({ member }) => String(member.user.id)],
  ];

  test.each(notMembers)("to %s answers 400, adding and changing nothing", async (_case, pick) => {
    const setup = await oneCard();
    const body = { title: "Other", assigneeId: pick(setup) };

    const answers = [
      await setup.owner.post(`/api/lists/${setup.lists[0]}/cards`, body),
      await setup.owner.patch(setup.cardPath, body),
    ];

    for (const answer of answers) {
      expect(answer.status).toBe(400);
      expect(answer.body).toEqual({ error: "The assignee must be a member of the board, or null" });
    }
    expect((await cardsOn(setup))[0]).toEqual([setup.card]);
  });
});

describe("a Member who goes", () => {
  /** A Board where the Member and the Owner each have a Card, in different Lists, and the Member has one on another Board. */
  async function boardWithAssignedCards() {
    const setup = await boardWithLists("To do", "Doing");
    const { owner, member, path } = setup;
    const other = (await owner.post("/api/boards", { name: "Compiler" })).body;
    const otherPath = `/api/boards/${other.id}`;
    await owner.post(`${otherPath}/members`, { email: member.user.email });
    const otherList = (await owner.post(`${otherPath}/lists`, { name: "A" })).body;
    const add = (listId: number, assigneeId: number) =>
      owner.post(`/api/lists/${listId}/cards`, { title: "A", assigneeId });
    await add(setup.lists[0]!, member.user.id);
    await add(setup.lists[0]!, owner.user.id);
    await add(setup.lists[1]!, member.user.id);
    await add(otherList.id, member.user.id);
    const assignees = async (board: string): Promise<(number | null)[]> =>
      (await owner.get(board)).body.lists.flatMap((list: { cards: { assigneeId: number | null }[] }) =>
        list.cards.map((card) => card.assigneeId),
      );
    return { ...setup, assignees, path, otherPath };
  }

  test.each(["owner", "member"] as const)(
    "removed by the %s has their Cards on that Board only unassigned, even if added again",
    async (by) => {
      const setup = await boardWithAssignedCards();
      const { owner, member, path, otherPath, assignees } = setup;

      expect((await setup[by].delete(`${path}/members/${member.user.id}`)).status).toBe(204);

      expect(await assignees(path)).toEqual([null, owner.user.id, null]);
      expect(await assignees(otherPath)).toEqual([member.user.id]);

      await owner.post(`${path}/members`, { email: member.user.email });

      expect(await assignees(path)).toEqual([null, owner.user.id, null]);
    },
  );

  test("while being assigned a Card does not keep it", async () => {
    const setup = await boardWithLists("To do");
    const { owner, member, path } = setup;
    const [card] = await addCards(setup, setup.lists[0]!, "A");

    for (let round = 0; round < 20; round++) {
      await owner.post(`${path}/members`, { email: member.user.email });

      const [assignment, removal] = await Promise.all([
        owner.patch(`/api/cards/${card!.id}`, { assigneeId: member.user.id }),
        owner.delete(`${path}/members/${member.user.id}`),
      ]);

      expect([200, 400]).toContain(assignment.status);
      expect(removal.status).toBe(204);
      expect((await cardsOn(setup))[0]![0]).toMatchObject({ assigneeId: null });
    }
  });
});

describe("moving a Card", () => {
  /** "To do" holds A, B and C, "Doing" holds D and E, and "Done" is empty. */
  async function threeLists() {
    const setup = await boardWithLists("To do", "Doing", "Done");
    const [todo, doing, done] = setup.lists as [number, number, number];
    const [a, b, c] = await addCards(setup, todo, "A", "B", "C");
    await addCards(setup, doing, "D", "E");
    return { ...setup, todo, doing, done, a: a!, b: b!, c: c! };
  }

  const inOrder = (...lists: string[]) => lists.map((titles) => [...titles].map((title, position) => [title, position]));

  test.each([
    ["down its List", "a", "todo", 2, ["BCA", "DE", ""]],
    ["up its List", "c", "todo", 0, ["CAB", "DE", ""]],
    ["to where it is", "b", "todo", 1, ["ABC", "DE", ""]],
    ["past the end of its List", "a", "todo", 99, ["BCA", "DE", ""]],
    ["into another List", "b", "doing", 1, ["AC", "DBE", ""]],
    ["to the end of another List", "a", "doing", 2, ["BC", "DEA", ""]],
    ["past the end of another List", "a", "doing", 1e20, ["BC", "DEA", ""]],
    ["into an empty List", "c", "done", 0, ["AB", "DE", "C"]],
    ["past the end of an empty List", "c", "done", 5, ["AB", "DE", "C"]],
  ] as const)("%s keeps both Lists without gaps", async (_case, card, list, position, expected) => {
    const setup = await threeLists();

    const moved = await setup.member.post(`/api/cards/${setup[card].id}/move`, { listId: setup[list], position });

    expect(moved.status).toBe(200);
    expect(await titlesOn(setup)).toEqual(inOrder(...expected));
    const onBoard = (await cardsOn(setup)).flat().find((each) => each.id === setup[card].id);
    expect(moved.body).toEqual(onBoard);
  });

  const badPosition = "The position must be a whole number, 0 or more";
  const badList = "Say which list to move the card to";

  test.each<[string, (list: number) => object | undefined, string]>([
    ["a negative position", (listId) => ({ listId, position: -1 }), badPosition],
    ["a fraction for a position", (listId) => ({ listId, position: 0.5 }), badPosition],
    ["a position written as text", (listId) => ({ listId, position: "1" }), badPosition],
    ["no position", (listId) => ({ listId }), badPosition],
    ["no List", () => ({ position: 0 }), badList],
    ["a List written as text", (listId) => ({ listId: String(listId), position: 0 }), badList],
    ["a List that is a fraction", (listId) => ({ listId: listId + 0.5, position: 0 }), badList],
    ["no body", () => undefined, badList],
  ])("answers 400 for %s, moving nothing", async (_case, body, error) => {
    const setup = await threeLists();

    const response = await setup.owner.post(`/api/cards/${setup.a.id}/move`, body(setup.doing));

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error });
    expect(await titlesOn(setup)).toEqual(inOrder("ABC", "DE", ""));
  });

  test("to a List on another Board, or none at all, is refused", async () => {
    const setup = await threeLists();
    const { owner, member, outsider } = setup;
    const boardOf = async (client: typeof owner) => {
      const board = (await client.post("/api/boards", { name: "Other" })).body;
      return (await client.post(`/api/boards/${board.id}/lists`, { name: "A" })).body.id as number;
    };
    // One the mover is a Member of, and one hidden from them.
    const lists = [await boardOf(member), await boardOf(outsider), 999999, 1e20];

    for (const listId of lists) {
      const response = await member.post(`/api/cards/${setup.a.id}/move`, { listId, position: 0 });

      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: "List not found" });
    }
    expect(await titlesOn(setup)).toEqual(inOrder("ABC", "DE", ""));
  });

  test("at the same moment as other moves, adds and deletes leaves no duplicate or missing positions", async () => {
    const setup = await threeLists();
    const { owner, member, todo, doing, done, a, b, c } = setup;
    const [d, e] = (await cardsOn(setup))[1]!;
    const move = (card: Card, listId: number, position: number) =>
      member.post(`/api/cards/${card.id}/move`, { listId, position });

    for (let round = 0; round < 10; round++) {
      const answers = await Promise.all([
        move(a, doing, 0),
        move(b, doing, 0),
        move(c, done, 0),
        move(d!, todo, 1),
        move(e!, doing, 9),
        owner.post(`/api/lists/${doing}/cards`, { title: "F" }),
      ]);

      expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200, 200, 200, 201]);
      const after = await cardsOn(setup);
      for (const cards of after) expect(cards.map((card) => card.position)).toEqual(cards.map((_, n) => n));
      expect(after.flat()).toHaveLength(6);

      expect((await owner.delete(`/api/cards/${answers[5]!.body.id}`)).status).toBe(204);
      await Promise.all([move(a, todo, 0), move(b, todo, 1), move(c, todo, 2), move(d!, doing, 0), move(e!, doing, 1)]);
    }
  });

  test("is kept across a restart", async () => {
    const setup = await threeLists();
    await setup.owner.post(`/api/cards/${setup.a.id}/move`, { listId: setup.done, position: 0 });

    await server.restart();

    expect(await titlesOn(setup)).toEqual(inOrder("BC", "DE", "A"));
  });
});
