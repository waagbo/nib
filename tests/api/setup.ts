import { randomUUID } from 'node:crypto';
import type { InjectOptions } from 'fastify';
import { afterAll, beforeAll, expect } from 'vitest';
import { buildApp } from '../../src/server/app.js';
import { createPool, migrate, type Db } from '../../src/server/db.js';
import { emptySchema } from '../schema.js';

type App = Awaited<ReturnType<typeof buildApp>>;

export const context = {} as { app: App; db: Db; time: number };

/** A real server on a real database, for one test file. */
export function useApp() {
  let drop: () => Promise<void>;
  beforeAll(async () => {
    const schema = await emptySchema(`test_${randomUUID().replaceAll('-', '')}`);
    drop = schema.drop;
    context.db = createPool(schema.url);
    await migrate(context.db);
    context.time = Date.now();
    context.app = await buildApp({ db: context.db, now: () => context.time });
  });
  afterAll(async () => {
    await context.app.close();
    await context.db.end();
    await drop();
  });
}

let addresses = 0;
export const newAddress = () => `10.0.${Math.floor(++addresses / 250)}.${addresses % 250}`;

export async function request(
  method: InjectOptions['method'],
  url: string,
  { cookie, body, ...rest }: { cookie?: string; body?: unknown } & Omit<InjectOptions, 'body'> = {},
) {
  const response = await context.app.inject({
    method,
    url,
    headers: { ...(cookie && { cookie }), ...rest.headers },
    payload: body as InjectOptions['payload'],
    remoteAddress: rest.remoteAddress,
  });
  return {
    status: response.statusCode,
    body: response.body ? response.json() : undefined,
    headers: response.headers,
    cookie: response.cookies[0] && `${response.cookies[0].name}=${response.cookies[0].value}`,
  };
}

export async function signup(name = 'Ada') {
  const email = `${name.toLowerCase()}-${randomUUID()}@example.com`;
  const response = await request('POST', '/api/signup', {
    body: { name, email, password: 'password123' },
    remoteAddress: newAddress(),
  });
  expect(response.status).toBe(201);
  const cookie = response.cookie!;
  return {
    id: response.body.id as number,
    email,
    cookie,
    get: (url: string) => request('GET', url, { cookie }),
    post: (url: string, body?: unknown) => request('POST', url, { cookie, body }),
    patch: (url: string, body?: unknown) => request('PATCH', url, { cookie, body }),
    delete: (url: string) => request('DELETE', url, { cookie }),
  };
}

export type Person = Awaited<ReturnType<typeof signup>>;

/** A board of the owner's, with lists and cards given by name. */
export async function makeBoard(owner: Person, lists: Record<string, string[]> = {}) {
  const board = (await owner.post('/api/boards', { name: 'Project' })).body;
  const ids: Record<string, number> = {};
  for (const [name, titles] of Object.entries(lists)) {
    ids[name] = (await owner.post(`/api/boards/${board.id}/lists`, { name })).body.id;
    for (const title of titles) {
      ids[title] = (await owner.post(`/api/lists/${ids[name]}/cards`, { title })).body.id;
    }
  }
  return { id: board.id as number, ids };
}

/** The board as {list name: card titles}, after checking that positions count from 0. */
export async function layout(person: Person, boardId: number) {
  const { body } = await person.get(`/api/boards/${boardId}`);
  body.lists.forEach((list: any, i: number) => {
    expect(list.position).toBe(i);
    list.cards.forEach((card: any, j: number) => expect(card.position).toBe(j));
  });
  return Object.fromEntries(
    body.lists.map((list: any) => [list.name, list.cards.map((card: any) => card.title)]),
  );
}
