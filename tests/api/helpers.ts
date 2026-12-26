import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { buildApp } from '../../src/server/app.js';
import { testDatabaseUrl } from '../database.js';

/** By default the server is behind a proxy, so that each visitor can have an address of their own. */
export async function startApp(databaseUrl = testDatabaseUrl, { trustProxy = true, webRoot }: { trustProxy?: boolean; webRoot?: string } = {}) {
  const app = buildApp({ databaseUrl, trustProxy, webRoot });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  return { url, close: () => app.close() };
}

let addresses = 0;

/** An address that no other visitor of this test file has. Rate limits are counted per address. */
export function newAddress() {
  const n = ++addresses;
  return `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
}

/** An HTTP client that keeps its cookie, as one browser at one address does. */
export function visitor(url: string, address = newAddress()) {
  let cookie = '';
  return {
    address,
    get cookie() {
      return cookie;
    },
    set cookie(value: string) {
      cookie = value;
    },
    /** A string body is sent as it is. `extra` headers replace the usual ones. */
    async send(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
      const headers: Record<string, string> = { 'x-forwarded-for': this.address };
      if (cookie) headers.cookie = cookie;
      if (body !== undefined) headers['content-type'] = 'application/json';
      Object.assign(headers, extra);
      const response = await fetch(url + path, {
        method,
        headers,
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0]!;
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : undefined, setCookie, headers: response.headers };
    },
  };
}

export type Visitor = ReturnType<typeof visitor>;

export const times = <T>(count: number, work: (index: number) => T) => Array.from({ length: count }, (_, index) => work(index));

/** The status of each answer, in order of size, for requests that are sent at once. */
export const statuses = async (answers: Promise<{ status: number }>[]) =>
  (await Promise.all(answers)).map((answer) => answer.status).sort();

export const newEmail = () => `${randomUUID()}@example.test`;

export async function signedUp(url: string, name = 'Ada', address?: string) {
  const user = visitor(url, address);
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
