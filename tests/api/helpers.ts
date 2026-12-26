import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { buildApp } from '../../src/server/app.js';
import { testDatabaseUrl } from '../database.js';

export async function startApp(databaseUrl = testDatabaseUrl) {
  const app = buildApp({ databaseUrl });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  return { url, close: () => app.close() };
}

/** An HTTP client that keeps its cookie, as one browser does. */
export function visitor(url: string) {
  let cookie = '';
  return {
    get cookie() {
      return cookie;
    },
    set cookie(value: string) {
      cookie = value;
    },
    async send(method: string, path: string, body?: unknown) {
      const headers: Record<string, string> = {};
      if (cookie) headers.cookie = cookie;
      if (body !== undefined) headers['content-type'] = 'application/json';
      const response = await fetch(url + path, {
        method,
        headers,
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0]!;
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : undefined, setCookie };
    },
  };
}

export type Visitor = ReturnType<typeof visitor>;

export const newEmail = () => `${randomUUID()}@example.test`;

export async function signedUp(url: string, name = 'Ada') {
  const user = visitor(url);
  const email = newEmail();
  const answer = await user.send('POST', '/api/signup', { name, email, password: 'correct horse' });
  expect(answer.status).toBe(201);
  return Object.assign(user, { id: answer.body.id as number, email, name });
}

export interface NewBoard {
  id: number;
  lists: number[];
  cards: Record<string, number>;
}

/** A board of `owner` with the given lists, and the titles of the cards in each. */
export async function boardWith(owner: Visitor, lists: Record<string, string[]> = {}): Promise<NewBoard> {
  const created = await owner.send('POST', '/api/boards', { name: 'Work' });
  expect(created.status).toBe(201);
  const board: NewBoard = { id: created.body.id, lists: [], cards: {} };
  for (const [name, titles] of Object.entries(lists)) {
    const list = await owner.send('POST', `/api/boards/${board.id}/lists`, { name });
    expect(list.status).toBe(201);
    board.lists.push(list.body.id);
    for (const title of titles) {
      const card = await owner.send('POST', `/api/lists/${list.body.id}/cards`, { title });
      expect(card.status).toBe(201);
      board.cards[title] = card.body.id;
    }
  }
  return board;
}

/** The card titles of each list, as the server has them, after checking that no position is missing or doubled. */
export async function titlesOn(member: Visitor, boardId: number): Promise<string[][]> {
  const answer = await member.send('GET', `/api/boards/${boardId}`);
  expect(answer.status).toBe(200);
  return answer.body.lists.map((list: { cards: { title: string; position: number }[] }) => {
    expect(list.cards.map((card) => card.position)).toEqual(list.cards.map((_, index) => index));
    return list.cards.map((card) => card.title);
  });
}
