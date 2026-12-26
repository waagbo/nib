import assert from "node:assert/strict";
import { test } from "node:test";
import type { Board, Card } from "../../src/shared/types.js";
import { testServer } from "./helpers.js";

const server = testServer();

function routes(boardId: number, listId: number, cardId: number, userId: number) {
  return [
    ["GET", `/boards/${boardId}`],
    ["PATCH", `/boards/${boardId}`, { name: "Mine now" }],
    ["DELETE", `/boards/${boardId}`],
    ["POST", `/boards/${boardId}/members`, { email: "user1@example.com" }],
    ["DELETE", `/boards/${boardId}/members/${userId}`],
    ["POST", `/boards/${boardId}/lists`, { name: "x" }],
    ["PATCH", `/lists/${listId}`, { name: "x" }],
    ["DELETE", `/lists/${listId}`],
    ["POST", `/lists/${listId}/cards`, { title: "x" }],
    ["PATCH", `/cards/${cardId}`, { title: "x" }],
    ["POST", `/cards/${cardId}/move`, { listId, position: 0 }],
    ["DELETE", `/cards/${cardId}`],
  ] as const;
}

test("without logging in, nothing about boards can be read or changed", async () => {
  const owner = await server.signUp();
  const { board, todo, cards } = await server.boardWithCards(owner, ["secret"]);
  const anyone = server.client();
  for (const [method, path, body] of routes(board.id, todo.id, cards[0]!.id, owner.user.id)) {
    await anyone.expect(401, method, path, body);
  }
  await anyone.expect(401, "GET", "/boards");
  await anyone.expect(401, "POST", "/boards", { name: "x" });
});

test("to someone who is not a member, the board does not exist", async () => {
  const owner = await server.signUp();
  const stranger = await server.signUp();
  const { board, todo, cards, read } = await server.boardWithCards(owner, ["secret"]);
  const before = await read();
  for (const [method, path, body] of routes(board.id, todo.id, cards[0]!.id, owner.user.id)) {
    await stranger.expect(404, method, path, body);
  }
  assert.deepEqual(await stranger.expect(200, "GET", "/boards"), []);
  assert.deepEqual(await read(), before);
});

test("the owner invites and removes; members work on the board but cannot manage it", async () => {
  const owner = await server.signUp("Olive");
  const member = await server.signUp("Milo");
  const third = await server.signUp("Tess");
  const { board, todo, cards, read } = await server.boardWithCards(owner, ["a"]);
  const members = `/boards/${board.id}/members`;

  await owner.expect(404, "POST", members, { email: "nobody@example.com" });
  assert.deepEqual(await owner.expect(201, "POST", members, { email: member.user.email }), member.user);
  await owner.expect(409, "POST", members, { email: member.user.email });

  assert.deepEqual(
    (await member.expect<Board[]>(200, "GET", "/boards")).map((b) => b.id),
    [board.id],
  );
  await member.expect(200, "PATCH", `/boards/${board.id}`, { name: "Renamed" });
  await member.expect(201, "POST", `/lists/${todo.id}/cards`, { title: "b" });
  await member.expect(403, "POST", members, { email: third.user.email });
  await member.expect(403, "DELETE", `/boards/${board.id}`);
  await member.expect(403, "DELETE", `${members}/${owner.user.id}`);
  await owner.expect(400, "DELETE", `${members}/${owner.user.id}`);
  await owner.expect(404, "DELETE", `${members}/${third.user.id}`);

  await owner.expect(200, "PATCH", `/cards/${cards[0]!.id}`, { assigneeId: member.user.id });
  await owner.expect(204, "DELETE", `${members}/${member.user.id}`);
  await member.expect(404, "GET", `/boards/${board.id}`);
  assert.equal((await read()).lists[0]!.cards[0]!.assigneeId, null);
});

test("a member can leave", async () => {
  const owner = await server.signUp();
  const member = await server.signUp();
  const { board } = await server.boardWithCards(owner);
  await owner.expect(201, "POST", `/boards/${board.id}/members`, { email: member.user.email });
  await member.expect(204, "DELETE", `/boards/${board.id}/members/${member.user.id}`);
  await member.expect(404, "GET", `/boards/${board.id}`);
});

test("cards cannot be moved to, or assigned from, outside their board", async () => {
  const owner = await server.signUp();
  const stranger = await server.signUp();
  const mine = await server.boardWithCards(owner, ["a"]);
  const theirs = await server.boardWithCards(stranger, ["b"]);
  const card = `/cards/${mine.cards[0]!.id}`;

  await owner.expect(400, "POST", `${card}/move`, { listId: theirs.todo.id, position: 0 });
  await owner.expect(400, "PATCH", card, { assigneeId: stranger.user.id });
  await owner.expect(400, "POST", `/lists/${mine.todo.id}/cards`, {
    title: "x",
    assigneeId: stranger.user.id,
  });
  assert.deepEqual(await theirs.titlesByList(), [["b"], []]);
  assert.deepEqual(await mine.titlesByList(), [["a"], []]);
  const kept = (await mine.read()).lists[0]!.cards[0] as Card;
  assert.equal(kept.assigneeId, null);
});
