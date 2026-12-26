import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect } from 'vitest';
import { buildApp } from '../../src/server/app.ts';
import { createPool, migrate, type Db } from '../../src/server/db.ts';
import { testDatabaseUrl } from '../database.ts';

export let app: Awaited<ReturnType<typeof buildApp>>;
export let db: Db;

export function useApp() {
  beforeAll(async () => {
    db = createPool(testDatabaseUrl('test'));
    await migrate(db);
    app = await buildApp({ db });
  });
  afterAll(async () => {
    await app.close();
    await db.end();
  });
}

let addresses = 0;
/** A public address nobody has used, so limits do not carry over between tests. */
export const newAddress = () => {
  addresses += 1;
  return `203.0.${Math.floor(addresses / 250)}.${addresses % 250}`;
};

export const newEmail = () => `${randomUUID()}@example.com`;

export async function request(method: string, url: string, body?: unknown, cookie?: string) {
  const response = await app.inject({
    method: method as 'GET',
    url,
    headers: {
      ...(cookie && { cookie }),
      ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    payload: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    status: response.statusCode,
    body: response.body ? response.json() : undefined,
    headers: response.headers,
    cookie: response.cookies.find((c) => c.name === 'session'),
  };
}

export async function signUp(name = 'Ada') {
  const email = newEmail();
  const response = await app.inject({
    method: 'POST',
    url: '/api/signup',
    headers: { 'x-forwarded-for': newAddress() },
    payload: { name, email, password: 'correct horse' },
  });
  expect(response.statusCode).toBe(201);
  const cookie = `session=${response.cookies[0].value}`;
  const user = response.json() as { id: number; name: string; email: string };
  const call = (method: string, url: string, body?: unknown) => request(method, url, body, cookie);
  return { ...user, cookie, call };
}

export type Person = Awaited<ReturnType<typeof signUp>>;

/** A board with two lists and a card, its owner, a member and a stranger. */
export async function scene() {
  const owner = await signUp('Owner');
  const member = await signUp('Member');
  const stranger = await signUp('Stranger');
  const board = (await owner.call('POST', '/api/boards', { name: 'Work' })).body;
  await owner.call('POST', `/api/boards/${board.id}/members`, { email: member.email });
  const todo = (await owner.call('POST', `/api/boards/${board.id}/lists`, { name: 'To do' })).body;
  const done = (await owner.call('POST', `/api/boards/${board.id}/lists`, { name: 'Done' })).body;
  const card = (await owner.call('POST', `/api/lists/${todo.id}/cards`, { title: 'First' })).body;
  return { owner, member, stranger, board, todo, done, card };
}

/** The names of the lists and the titles of their cards, in order. */
export async function layout(person: Person, boardId: number) {
  const { body } = await person.call('GET', `/api/boards/${boardId}`);
  return body.lists.map((list: { name: string; position: number; cards: { title: string; position: number }[] }, i: number) => {
    expect(list.position).toBe(i);
    list.cards.forEach((card, j) => expect(card.position).toBe(j));
    return [list.name, ...list.cards.map((card) => card.title)];
  });
}
