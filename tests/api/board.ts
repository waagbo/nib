import { expect } from 'vitest';
import type { BoardContents, Card, List } from '../../src/shared/api.js';
import type { Client } from './client.js';

export async function newBoard(http: Client, listNames: string[] = ['To do', 'Done']) {
  const board = await http.post('/api/boards', { name: 'Work' });
  expect(board.status).toBe(201);
  const lists: List[] = [];
  for (const name of listNames) {
    lists.push((await http.post(`/api/boards/${board.body.id}/lists`, { name })).body);
  }
  return { id: board.body.id as string, lists };
}

export async function addCards(http: Client, listId: string, titles: string[]) {
  const cards: Card[] = [];
  for (const title of titles) cards.push((await http.post(`/api/lists/${listId}/cards`, { title })).body);
  return cards;
}

export async function readBoard(http: Client, boardId: string): Promise<BoardContents> {
  const res = await http.get(`/api/boards/${boardId}`);
  expect(res.status).toBe(200);
  return res.body;
}

/** The card titles of each list, in order. */
export async function titles(http: Client, boardId: string) {
  return (await readBoard(http, boardId)).lists.map((list) => list.cards.map((card) => card.title));
}

/** Positions of each list, which should always read 0, 1, 2… */
export async function positions(http: Client, boardId: string) {
  return (await readBoard(http, boardId)).lists.map((list) => list.cards.map((card) => card.position));
}
