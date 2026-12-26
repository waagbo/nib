import assert from "node:assert/strict";
import { test } from "node:test";
import type { Board, Card, List } from "../../src/shared/types.js";
import { testServer } from "./helpers.js";

const server = testServer();

test("boards are created, listed, renamed and deleted with everything on them", async () => {
  const owner = await server.signUp();
  const { board, todo, cards } = await server.boardWithCards(owner, ["a"]);
  assert.deepEqual(board, { id: board.id, name: "Work", ownerId: owner.user.id });
  assert.deepEqual(await owner.expect(200, "PATCH", `/boards/${board.id}`, { name: "Play" }), {
    ...board,
    name: "Play",
  });
  assert.deepEqual(
    (await owner.expect<Board[]>(200, "GET", "/boards")).map((b) => b.name),
    ["Play"],
  );
  await owner.expect(204, "DELETE", `/boards/${board.id}`);
  await owner.expect(404, "GET", `/boards/${board.id}`);
  await owner.expect(404, "PATCH", `/lists/${todo.id}`, { name: "x" });
  await owner.expect(404, "PATCH", `/cards/${cards[0]!.id}`, { title: "x" });
});

test("lists are added last, renamed, reordered and deleted", async () => {
  const owner = await server.signUp();
  const { board, todo, done, read } = await server.boardWithCards(owner, ["a"]);
  const third = await owner.expect<List>(201, "POST", `/boards/${board.id}/lists`, { name: "Third" });
  assert.equal(third.position, 2);
  const names = async () => (await read()).lists.map((l) => `${l.position}:${l.name}`);

  assert.deepEqual(await owner.expect(200, "PATCH", `/lists/${third.id}`, { position: 0, name: "First" }), {
    id: third.id,
    name: "First",
    position: 0,
  });
  assert.deepEqual(await names(), ["0:First", "1:To do", "2:Done"]);
  await owner.expect(200, "PATCH", `/lists/${third.id}`, { position: 99 });
  assert.deepEqual(await names(), ["0:To do", "1:Done", "2:First"]);
  await owner.expect(204, "DELETE", `/lists/${todo.id}`);
  assert.deepEqual(await names(), ["0:Done", "1:First"]);
  const cards = await server.db().query("SELECT 1 FROM cards WHERE list_id = $1", [todo.id]);
  assert.equal(cards.rowCount, 0);
  await owner.expect(400, "PATCH", `/lists/${done.id}`, {});
  await owner.expect(400, "PATCH", `/lists/${done.id}`, { position: -1 });
  await owner.expect(400, "PATCH", `/lists/${done.id}`, { position: 1.5 });
});

test("a card keeps its fields, and a change touches only what it names", async () => {
  const owner = await server.signUp();
  const { todo, read } = await server.boardWithCards(owner);
  const card = await owner.expect<Card>(201, "POST", `/lists/${todo.id}/cards`, {
    title: " Ship ",
    description: "All of it",
    dueDate: "2027-03-01",
    assigneeId: owner.user.id,
  });
  assert.deepEqual(card, {
    id: card.id,
    listId: todo.id,
    title: "Ship",
    description: "All of it",
    dueDate: "2027-03-01",
    assigneeId: owner.user.id,
    position: 0,
  });
  await owner.expect(200, "PATCH", `/cards/${card.id}`, { title: "Sail" });
  assert.deepEqual((await read()).lists[0]!.cards[0], { ...card, title: "Sail" });
  const cleared = await owner.expect<Card>(200, "PATCH", `/cards/${card.id}`, {
    dueDate: null,
    assigneeId: null,
    description: "",
  });
  assert.deepEqual(cleared, { ...card, title: "Sail", dueDate: null, assigneeId: null, description: "" });

  for (const bad of [
    { title: "" },
    { title: "x".repeat(201) },
    { description: "x".repeat(10_001) },
    { dueDate: "2027-02-30" },
    { dueDate: "" },
    { assigneeId: "1" },
  ]) {
    await owner.expect(400, "PATCH", `/cards/${card.id}`, bad);
  }
  await owner.expect(404, "PATCH", "/cards/999999", { title: "x" });
  await owner.expect(404, "PATCH", "/cards/99999999999", { title: "x" });
  await owner.expect(404, "PATCH", "/cards/abc", { title: "x" });
});

test("moving and deleting cards keeps the order without gaps", async () => {
  const owner = await server.signUp();
  const { todo, done, cards, titlesByList } = await server.boardWithCards(owner, ["a", "b", "c"]);
  const [a, b, c] = cards as [Card, Card, Card];
  const move = (card: Card, listId: number, position: number) =>
    owner.expect<Card>(200, "POST", `/cards/${card.id}/move`, { listId, position });

  await move(c, todo.id, 0);
  assert.deepEqual(await titlesByList(), [["c", "a", "b"], []]);
  await move(c, todo.id, 2);
  assert.deepEqual(await titlesByList(), [["a", "b", "c"], []]);
  assert.equal((await move(b, done.id, 50)).position, 0);
  await move(a, done.id, 0);
  assert.deepEqual(await titlesByList(), [["c"], ["a", "b"]]);
  await owner.expect(204, "DELETE", `/cards/${a.id}`);
  assert.deepEqual(await titlesByList(), [["c"], ["b"]]);
});

test("changes made at the same time do not collide", async () => {
  const owner = await server.signUp();
  const { todo, done, cards, titlesByList } = await server.boardWithCards(owner);
  const made = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      owner.expect<Card>(201, "POST", `/lists/${todo.id}/cards`, { title: `${i}` }),
    ),
  );
  assert.equal(cards.length, 0);
  await titlesByList(); // checks that positions are 0..11
  await Promise.all(
    made.map((card, i) =>
      owner.expect(200, "POST", `/cards/${card.id}/move`, { listId: i % 2 ? done.id : todo.id, position: 0 }),
    ),
  );
  const after = await titlesByList();
  assert.deepEqual(
    after.map((list) => list.length),
    [6, 6],
  );
});
