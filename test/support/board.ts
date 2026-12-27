import { expect } from "vitest";
import type { BoardDetails, Card } from "../../src/shared/types.js";
import type { Client } from "./app.js";

/** Creates a board with one list per name and the given cards in each. */
export async function createBoard(client: Client, lists: Record<string, string[]>) {
  const board = (await client.post("/api/boards", { name: "Project" })).body as { id: number };
  const listIds: Record<string, number> = {};
  const cardIds: Record<string, number> = {};
  for (const [name, titles] of Object.entries(lists)) {
    listIds[name] = (await client.post(`/api/boards/${board.id}/lists`, { name })).body.id;
    for (const title of titles) {
      cardIds[title] = (await client.post(`/api/lists/${listIds[name]}/cards`, { title })).body.id;
    }
  }
  return { id: board.id, listIds, cardIds };
}

/** The board as `{ list name: card titles }`, after checking that positions count from 0. */
export async function readLayout(client: Client, boardId: number) {
  const response = await client.get(`/api/boards/${boardId}`);
  expect(response.status).toBe(200);
  const board = response.body as BoardDetails;
  const inOrder = (items: { position: number }[]) =>
    expect(items.map((item) => item.position)).toEqual(items.map((_, index) => index));
  inOrder(board.lists);
  board.lists.forEach((list) => inOrder(list.cards));
  return Object.fromEntries(board.lists.map((list) => [list.name, list.cards.map((card: Card) => card.title)]));
}

export async function invite(owner: Client, boardId: number, email: string) {
  expect((await owner.post(`/api/boards/${boardId}/members`, { email })).status).toBe(201);
}
