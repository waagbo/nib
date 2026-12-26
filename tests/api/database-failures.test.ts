import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { startServer, type RunningServer } from '../../src/server/server.js';
import { createTestDatabase } from '../database.js';
import { addCards, newBoard, titles } from './board.js';
import { client, signedUp } from './client.js';
import { databaseProxy } from './proxy.js';

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;

const anError = { error: expect.any(String) };

/** Retries until the server has found the database again, as it does without a restart. */
const recovers = (request: () => Promise<{ status: number }>, status = 200) =>
  expect.poll(async () => (await request()).status, { timeout: 15_000, interval: 200 }).toBe(status);

describe('when the database is down at start', () => {
  test('the server stays up, answers 503, and prepares its tables once the database is back', async () => {
    const db = await createTestDatabase();
    const proxy = await databaseProxy(db.url);
    proxy.down();
    const server = await startServer({ databaseUrl: proxy.url, port: 0 });
    try {
      const http = client(server.url);
      const signup = () => http.post('/api/signup', { name: 'Ada', email: 'a@b.se', password: 'correct horse' });
      for (const res of [await http.get('/api/me'), await signup(), await http.get('/api/boards')]) {
        expect(res.status).toBe(503);
        expect(res.body).toEqual(anError);
      }

      proxy.up();
      await server.ready;
      expect((await signup()).status).toBe(201);
    } finally {
      await server.close();
      await proxy.close();
      await db.drop();
    }
  });

  test('a database that never answers does not hold the start up for good', async () => {
    const db = await createTestDatabase();
    const proxy = await databaseProxy(db.url);
    proxy.silent();
    const server = await startServer({ databaseUrl: proxy.url, port: 0 });
    try {
      expect((await client(server.url).get('/api/me')).status).toBe(503);
      proxy.up();
      await server.ready;
      expect((await client(server.url).get('/api/me')).status).toBe(401);
    } finally {
      await server.close();
      await proxy.close();
      await db.drop();
    }
  });
});

describe('a second start', () => {
  test('keeps what is there, also when two servers start at once', async () => {
    const db = await createTestDatabase();
    const servers: RunningServer[] = [];
    const start = async () => {
      const server = await startServer({ databaseUrl: db.url, port: 0 });
      servers.push(server);
      await server.ready;
      return server;
    };
    try {
      const [first] = await Promise.all([start(), start()]);
      const http = await signedUp(first.url);
      await newBoard(http);
      const third = await start();
      expect((await client(third.url).get('/api/me')).status).toBe(401);
      expect((await http.get('/api/boards')).body).toHaveLength(1);
    } finally {
      for (const server of servers) await server.close();
      await db.drop();
    }
  });
});

describe('while running', () => {
  let db: TestDatabase;
  let proxy: Awaited<ReturnType<typeof databaseProxy>>;
  let server: RunningServer;

  beforeAll(async () => {
    db = await createTestDatabase();
    proxy = await databaseProxy(db.url);
    server = await startServer({ databaseUrl: proxy.url, port: 0 });
    await server.ready;
  });
  afterEach(async () => {
    proxy.up();
    await db.sql('DROP TRIGGER IF EXISTS fault ON cards');
  });
  afterAll(async () => {
    await server.close();
    await proxy.close();
    await db.drop();
  });

  /** A board with cards A, B, C on the first list, and a move of A to the second. */
  async function setup() {
    const http = await signedUp(server.url);
    const board = await newBoard(http);
    const [a] = await addCards(http, board.lists[0]!.id, ['A', 'B', 'C']);
    const move = () => http.post(`/api/cards/${a!.id}/move`, { listId: board.lists[1]!.id, position: 0 });
    const untouched = [['A', 'B', 'C'], []];
    return { http, board, move, untouched };
  }

  /** Makes every change to a card run `body` in the database first. */
  async function onCardChange(body: string) {
    await db.sql(`CREATE OR REPLACE FUNCTION fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN ${body}; RETURN NEW; END $$`);
    await db.sql('CREATE TRIGGER fault BEFORE INSERT OR UPDATE ON cards FOR EACH ROW EXECUTE FUNCTION fault()');
  }

  test.each(['UPDATE cards SET list_id', 'COMMIT'])(
    'a connection that drops before %s gives an error and writes nothing',
    async (query) => {
      const { http, board, move, untouched } = await setup();
      proxy.cutBefore(query);
      const res = await move();
      expect(proxy.waitingToCut).toBe(false);
      expect(res.status).toBe(503);
      expect(res.body).toEqual(anError);
      await recovers(() => http.get('/api/me'));
      expect(await titles(http, board.id)).toEqual(untouched);
      expect((await move()).status).toBe(200);
    },
  );

  test('a dropped sign-up leaves no half-made user behind', async () => {
    const body = { name: 'Ada', email: 'half@example.com', password: 'correct horse' };
    proxy.cutBefore('INSERT INTO sessions');
    const res = await client(server.url).post('/api/signup', body);
    expect(res.status).toBe(503);
    expect((await client(server.url).post('/api/signup', body)).status).toBe(201);
  });

  test('an unreachable database gives errors until it is back', async () => {
    const { http, board, move, untouched } = await setup();
    proxy.down();
    for (const res of [await move(), await http.get('/api/boards'), await http.get('/api/me')]) {
      expect(res.status).toBe(503);
      expect(res.body).toEqual(anError);
    }
    proxy.up();
    await recovers(() => http.get('/api/me'));
    expect(await titles(http, board.id)).toEqual(untouched);
  });

  test('a database that never answers gets an error after 5 seconds, and it recovers', async () => {
    const { http, board, move, untouched } = await setup();
    proxy.silent();
    const started = Date.now();
    const res = await move();
    expect(Date.now() - started).toBeGreaterThan(4_900);
    expect(Date.now() - started).toBeLessThan(7_000);
    expect(res.status).toBe(503);
    expect(res.body).toEqual(anError);
    proxy.up();
    await recovers(() => http.get('/api/me'));
    expect(await titles(http, board.id)).toEqual(untouched);
  });

  test.each([
    ['one slow statement', 'PERFORM pg_sleep(8)'],
    ['statements that are only slow together', 'PERFORM pg_sleep(2)'],
  ])('%s gives an error after 5 seconds and writes nothing', async (_label, body) => {
    const { http, board, move, untouched } = await setup();
    await onCardChange(body);
    const started = Date.now();
    const res = await move();
    expect(Date.now() - started).toBeLessThan(7_000);
    expect(res.status).toBe(503);
    expect(res.body).toEqual(anError);
    await db.sql('DROP TRIGGER fault ON cards');
    expect(await titles(http, board.id)).toEqual(untouched);
    expect((await move()).status).toBe(200);
  });

  test('a database error gives { error }, writes nothing, and the server carries on', async () => {
    const { http, board, move, untouched } = await setup();
    // Fails at the last statement, after the other cards have already been renumbered.
    await onCardChange(`IF NEW.title = 'A' THEN RAISE EXCEPTION 'boom'; END IF`);
    const res = await move();
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Something went wrong on the server.' });
    expect(await titles(http, board.id)).toEqual(untouched);
  });
});
