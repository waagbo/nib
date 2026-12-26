import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { startServer, type RunningServer } from '../../src/server/server.js';
import { createTestDatabase } from '../database.js';
import { newBoard, readBoard } from './board.js';
import { signedUp, type Client } from './client.js';
import { databaseProxy } from './proxy.js';

let db: Awaited<ReturnType<typeof createTestDatabase>>;
let proxy: Awaited<ReturnType<typeof databaseProxy>>;
let server: RunningServer;

beforeAll(async () => {
  db = await createTestDatabase();
  proxy = await databaseProxy(db.url);
  server = await startServer({ databaseUrl: proxy.url, port: 0 });
  await server.ready;
});
afterEach(() => proxy.up());
afterAll(async () => {
  await server.close();
  await proxy.close();
  await db.drop();
});

/** One of each thing that can be created: how to create it, and how to see all of them. */
const kinds = {
  board: async (http: Client) => ({
    path: '/api/boards',
    body: { name: 'New' },
    all: async () => (await http.get('/api/boards')).body.filter((board: any) => board.name === 'New'),
  }),
  list: async (http: Client) => {
    const board = await newBoard(http, []);
    return {
      path: `/api/boards/${board.id}/lists`,
      body: { name: 'New' },
      all: async () => (await readBoard(http, board.id)).lists,
    };
  },
  card: async (http: Client) => {
    const board = await newBoard(http, ['To do']);
    return {
      path: `/api/lists/${board.lists[0]!.id}/cards`,
      body: { title: 'New' },
      all: async () => (await readBoard(http, board.id)).lists[0]!.cards,
    };
  },
};

describe.each(Object.entries(kinds))('creating a %s', (_kind, arrange) => {
  test.each(['drop', 'silence'] as const)(
    'whose saving is not confirmed (%s) can be retried without making a second one',
    async (how) => {
      const http = await signedUp(server.url);
      const { path, body, all } = await arrange(http);
      const id = randomUUID();

      proxy.loseReplyTo('COMMIT', how);
      const lost = await http.post(path, { ...body, id });
      expect(proxy.waitingToCut).toBe(false);
      expect(lost.status).toBe(503);
      proxy.up();
      await expect.poll(async () => (await http.get('/api/me')).status, { timeout: 15_000 }).toBe(200);
      expect(await all()).toHaveLength(1);

      const again = await http.post(path, { ...body, id });
      expect(again.status).toBe(201);
      expect(again.body.id).toBe(id);
      expect(await all()).toHaveLength(1);
    },
  );

  test('twice at once with one id makes one', async () => {
    const http = await signedUp(server.url);
    const { path, body, all } = await arrange(http);
    const id = randomUUID();
    const both = await Promise.all([http.post(path, { ...body, id }), http.post(path, { ...body, id })]);
    expect(both.map((res) => res.status)).toEqual([201, 201]);
    expect(await all()).toHaveLength(1);
  });

  test('with the id of another user’s gives nothing of theirs away', async () => {
    const owner = await signedUp(server.url);
    const theirs = await arrange(owner);
    const id = randomUUID();
    await owner.post(theirs.path, { ...theirs.body, id });

    const stranger = await signedUp(server.url, 'Eve');
    const own = await arrange(stranger);
    const key = 'name' in own.body ? 'name' : 'title';
    const res = await stranger.post(own.path, { [key]: 'Mine', id });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'That could not be saved. Try again.' });
  });

  test('refuses an id that is not one', async () => {
    const http = await signedUp(server.url);
    const { path, body, all } = await arrange(http);
    for (const id of ['nonsense', 7, null]) {
      const res = await http.post(path, { ...body, id });
      expect([id, res.status]).toEqual([id, 400]);
    }
    expect(await all()).toHaveLength(0);
  });
});
