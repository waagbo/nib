import { expect, test } from "vitest";
import type { BoardContents } from "../../src/shared/types.js";
import { signedUp, startApp, visitor } from "./client.js";

const app = await startApp();

async function team() {
  const owner = await signedUp(app, "Olga");
  const member = await signedUp(app, "Mika");
  const outsider = await signedUp(app, "Otto");
  const board = (await owner.post("/api/boards", { name: "Roadmap" })).body;
  await owner.post(`/api/boards/${board.id}/members`, { email: member.user.email });
  const url = `/api/boards/${board.id}`;
  const addList = async (name: string) => (await member.post(`${url}/lists`, { name })).body;
  const addCard = async (listId: number, title: string) =>
    (await member.post(`/api/lists/${listId}/cards`, { title })).body;
  const read = async (): Promise<BoardContents> => (await owner.get(url)).body;
  /** The board as `{ list name: card titles }`, in order, with the positions checked. */
  const layout = async () => {
    const { lists } = await read();
    expect(lists.map((l) => l.position)).toEqual(lists.map((_, i) => i));
    for (const l of lists) expect(l.cards.map((c) => c.position)).toEqual(l.cards.map((_, i) => i));
    return lists.map((l) => [l.name, l.cards.map((c) => c.title)]);
  };
  return { owner, member, outsider, board, url, addList, addCard, read, layout };
}

test("lists and cards are placed last", async () => {
  const { member, url, addList, addCard, layout } = await team();

  const list = await member.post(`${url}/lists`, { name: "To do" });
  const doing = await addList("Doing");
  const card = await member.post(`/api/lists/${list.body.id}/cards`, { title: "First" });
  await addCard(list.body.id, "Second");

  expect(list).toMatchObject({ status: 201, body: { name: "To do", position: 0 } });
  expect(doing.position).toBe(1);
  expect(card.status).toBe(201);
  expect(card.body).toEqual({
    id: expect.any(Number),
    listId: list.body.id,
    title: "First",
    description: "",
    dueDate: null,
    assigneeId: null,
    position: 0,
  });
  expect(await layout()).toEqual([
    ["To do", ["First", "Second"]],
    ["Doing", []],
  ]);
});

test("a list is renamed and moved, and the others make room", async () => {
  const { member, addList, layout } = await team();
  const a = await addList("A");
  await addList("B");
  await addList("C");

  const moved = await member.patch(`/api/lists/${a.id}`, { position: 1 });
  expect(moved).toMatchObject({ status: 200, body: { id: a.id, name: "A", position: 1 } });
  expect((await layout()).map(([name]) => name)).toEqual(["B", "A", "C"]);

  await member.patch(`/api/lists/${a.id}`, { name: "Z", position: 99 });
  expect((await layout()).map(([name]) => name)).toEqual(["B", "C", "Z"]);
});

test("deleting a list deletes its cards and closes the gap", async () => {
  const { member, addList, addCard, layout } = await team();
  const a = await addList("A");
  await addList("B");
  const card = await addCard(a.id, "gone");

  expect((await member.delete(`/api/lists/${a.id}`)).status).toBe(204);

  expect(await layout()).toEqual([["B", []]]);
  expect((await member.patch(`/api/cards/${card.id}`, { title: "x" })).status).toBe(404);
});

test("a card moves within its list and to another list", async () => {
  const { member, addList, addCard, layout } = await team();
  const a = await addList("A");
  const b = await addList("B");
  const one = await addCard(a.id, "1");
  await addCard(a.id, "2");
  await addCard(a.id, "3");

  await member.post(`/api/cards/${one.id}/move`, { listId: a.id, position: 2 });
  expect(await layout()).toEqual([
    ["A", ["2", "3", "1"]],
    ["B", []],
  ]);

  const moved = await member.post(`/api/cards/${one.id}/move`, { listId: b.id, position: 50 });
  expect(moved).toMatchObject({ status: 200, body: { id: one.id, listId: b.id, position: 0 } });
  expect(await layout()).toEqual([
    ["A", ["2", "3"]],
    ["B", ["1"]],
  ]);
});

test("a card cannot move to another board", async () => {
  const { member, outsider, addList, addCard, layout } = await team();
  const a = await addList("A");
  const card = await addCard(a.id, "1");
  const own = (await member.post("/api/boards", { name: "Other" })).body;
  const ownList = (await member.post(`/api/boards/${own.id}/lists`, { name: "X" })).body;
  const foreign = (await outsider.post("/api/boards", { name: "Secret" })).body;
  const foreignList = (await outsider.post(`/api/boards/${foreign.id}/lists`, { name: "Y" })).body;
  const move = (listId: number) => member.post(`/api/cards/${card.id}/move`, { listId, position: 0 });

  expect((await move(ownList.id)).status).toBe(400);
  expect((await move(foreignList.id)).status).toBe(404);
  expect((await move(2_000_000_000)).status).toBe(404);
  expect(await layout()).toEqual([["A", ["1"]]]);
});

test.each([undefined, null, "first"])("a move to the list %s is a bad request", async (listId) => {
  const { member, addList, addCard } = await team();
  const card = await addCard((await addList("A")).id, "1");

  expect((await member.post(`/api/cards/${card.id}/move`, { listId, position: 0 })).status).toBe(400);
});

test("deleting a card closes the gap", async () => {
  const { member, addList, addCard, layout } = await team();
  const a = await addList("A");
  const one = await addCard(a.id, "1");
  await addCard(a.id, "2");

  expect((await member.delete(`/api/cards/${one.id}`)).status).toBe(204);
  expect(await layout()).toEqual([["A", ["2"]]]);
  expect((await member.delete(`/api/cards/${one.id}`)).status).toBe(404);
});

test("saving a card changes only the fields that were sent", async () => {
  const { owner, member, addList, addCard } = await team();
  const a = await addList("A");
  const card = await addCard(a.id, "Title");
  const url = `/api/cards/${card.id}`;

  await owner.patch(url, { description: "  Details\n", dueDate: "2027-03-01", assigneeId: member.user.id });
  const renamed = await member.patch(url, { title: "New title" });

  expect(renamed.status).toBe(200);
  expect(renamed.body).toEqual({
    ...card,
    title: "New title",
    description: "  Details\n",
    dueDate: "2027-03-01",
    assigneeId: member.user.id,
  });
  const cleared = await member.patch(url, { dueDate: null, assigneeId: null, description: "" });
  expect(cleared.body).toMatchObject({ title: "New title", dueDate: null, assigneeId: null, description: "" });
});

test("a card can be created with every field", async () => {
  const { member, addList } = await team();
  const a = await addList("A");
  const fields = { title: "T", description: "D", dueDate: "2028-02-29", assigneeId: member.user.id };

  const created = await member.post(`/api/lists/${a.id}/cards`, fields);

  expect(created).toMatchObject({ status: 201, body: fields });
});

test.each([
  ["an empty title", { title: " " }],
  ["a title of 201 characters", { title: "a".repeat(201) }],
  ["a description of 10,001 characters", { description: "a".repeat(10_001) }],
  ["a date that does not exist", { dueDate: "2027-02-29" }],
  ["a date in another form", { dueDate: "01.03.2027" }],
  ["the year 0", { dueDate: "0000-01-01" }],
  ["an assignee who is not a number", { assigneeId: "1" }],
  ["an assignee number that no account can have", { assigneeId: 3_000_000_000 }],
])("a card with %s is refused", async (_, change) => {
  const { member, addList, addCard } = await team();
  const card = await addCard((await addList("A")).id, "Title");

  expect((await member.patch(`/api/cards/${card.id}`, change)).status).toBe(400);
});

test("the longest names, titles and descriptions are accepted", async () => {
  const { member, url, addList } = await team();
  const a = await addList("a".repeat(100));
  const long = { title: "t".repeat(200), description: "€".repeat(10_000) };

  expect((await member.post(`/api/lists/${a.id}/cards`, long)).status).toBe(201);
  expect((await member.post(`${url}/lists`, { name: "a".repeat(101) })).status).toBe(400);
});

test.each([-1, 1.5, "0", null])("the position %s is refused", async (position) => {
  const { member, addList, addCard } = await team();
  const a = await addList("A");
  const card = await addCard(a.id, "1");

  expect((await member.post(`/api/cards/${card.id}/move`, { listId: a.id, position })).status).toBe(400);
  expect((await member.patch(`/api/lists/${a.id}`, { position })).status).toBe(400);
});

test("only a member of the board can be assigned", async () => {
  const { member, outsider, addList, addCard } = await team();
  const card = await addCard((await addList("A")).id, "1");

  const res = await member.patch(`/api/cards/${card.id}`, { assigneeId: outsider.user.id });

  expect(res).toMatchObject({ status: 400, body: { error: "That person is not a member of the board" } });
});

test.each(["leaves", "is removed"])("when a member %s, their cards there have nobody assigned", async (how) => {
  const { owner, member, url, addList, addCard, read } = await team();
  const card = await addCard((await addList("A")).id, "1");
  await member.patch(`/api/cards/${card.id}`, { assigneeId: member.user.id });
  const other = (await member.post("/api/boards", { name: "Mine" })).body;
  const list = (await member.post(`/api/boards/${other.id}/lists`, { name: "X" })).body;
  await member.post(`/api/lists/${list.id}/cards`, { title: "kept", assigneeId: member.user.id });

  await (how === "leaves" ? member : owner).delete(`${url}/members/${member.user.id}`);

  expect((await read()).lists[0].cards[0].assigneeId).toBeNull();
  expect((await member.get(`/api/boards/${other.id}`)).body.lists[0].cards[0].assigneeId).toBe(member.user.id);
});

test("lists and cards of a board you are not on do not exist", async () => {
  const { outsider, url, addList, addCard } = await team();
  const a = await addList("A");
  const card = await addCard(a.id, "1");
  const nobody = visitor(app);
  const requests = [
    ["POST", `${url}/lists`, { name: "x" }],
    ["PATCH", `/api/lists/${a.id}`, { name: "x" }],
    ["DELETE", `/api/lists/${a.id}`, undefined],
    ["POST", `/api/lists/${a.id}/cards`, { title: "x" }],
    ["PATCH", `/api/cards/${card.id}`, { title: "x" }],
    ["POST", `/api/cards/${card.id}/move`, { listId: a.id, position: 0 }],
    ["DELETE", `/api/cards/${card.id}`, undefined],
  ] as const;

  for (const [method, path, body] of requests) {
    expect((await outsider.send(method, path, body)).status).toBe(404);
    expect((await nobody.send(method, path, body)).status).toBe(401);
  }
});

test("cards added and moved at the same moment keep the order whole", async () => {
  const { owner, member, addList, addCard, layout } = await team();
  const a = await addList("A");
  const b = await addList("B");
  const cards = await Promise.all(Array.from({ length: 8 }, (_, i) => addCard(a.id, `${i}`)));

  const moves = await Promise.all(
    cards.map((card, i) =>
      (i % 2 ? owner : member).post(`/api/cards/${card.id}/move`, { listId: i % 3 ? b.id : a.id, position: 0 }),
    ),
  );

  expect(moves.map((m) => m.status)).toEqual(Array(8).fill(200));
  const titles = (await layout()).flatMap(([, list]) => list as string[]);
  expect(titles.sort()).toEqual(["0", "1", "2", "3", "4", "5", "6", "7"]);
});
