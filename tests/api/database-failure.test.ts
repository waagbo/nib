import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { freshDatabase } from '../database.js';
import { boardWith, newEmail, signedUp, startApp, titlesOn, visitor } from './helpers.js';
import { databaseProxy } from './proxy.js';

const unavailable = { status: 503, body: { error: expect.any(String) } };
const account = () => ({ name: 'Ada', email: newEmail(), password: 'correct horse' });

async function query(databaseUrl: string, sql: string) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  const { rows } = await client.query(sql);
  await client.end();
  return rows;
}

let database: Awaited<ReturnType<typeof freshDatabase>>;
let proxy: Awaited<ReturnType<typeof databaseProxy>>;
beforeAll(async () => {
  database = await freshDatabase();
  proxy = await databaseProxy(database.url);
  // Keeps the expected errors out of the test output.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(async () => {
  await proxy.close();
  await database.drop();
});

describe('a database that is down at startup', () => {
  it('gets 503, and works without a restart once the database is there', async () => {
    proxy.down();
    const app = await startApp(proxy.url);
    try {
      const ada = visitor(app.url);
      expect(await ada.send('POST', '/api/signup', account())).toMatchObject(unavailable);
      expect(await ada.send('POST', '/api/login', account())).toMatchObject(unavailable);

      proxy.up();
      // The tables appear without any request asking for them.
      await vi.waitFor(
        async () => {
          const [row] = await query(database.url, `SELECT to_regclass('cards') AS cards`);
          expect(row.cards).toBe('cards');
        },
        { timeout: 4000, interval: 100 },
      );
      expect((await ada.send('POST', '/api/signup', account())).status).toBe(201);
    } finally {
      await app.close();
    }
  });
});

describe('a database that fails later', () => {
  let app: Awaited<ReturnType<typeof startApp>>;
  beforeAll(async () => {
    proxy.up();
    app = await startApp(proxy.url);
  });
  afterAll(() => app.close());

  it('gets 503 while it is down, and keeps everything when it is back', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': ['a'], Done: [] });
    proxy.down();
    expect(await ada.send('GET', '/api/me')).toMatchObject(unavailable);
    expect(await ada.send('GET', `/api/boards/${board.id}`)).toMatchObject(unavailable);
    const move = { listId: board.lists[1], position: 0 };
    expect(await ada.send('POST', `/api/cards/${board.cards.a}/move`, move)).toMatchObject(unavailable);
    expect(await ada.send('POST', '/api/logout')).toMatchObject(unavailable);
    proxy.up();
    expect(await titlesOn(ada, board.id)).toEqual([['a'], []]);
  });

  it.each(['SET list_id', 'COMMIT'])('writes nothing of a move when the connection is lost before %s', async (at) => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': ['a', 'b', 'c'], Done: ['x'] });
    const move = () => ada.send('POST', `/api/cards/${board.cards.a}/move`, { listId: board.lists[1], position: 0 });
    if (at === 'COMMIT') {
      // The session check commits first; cut the commit that follows the move's update.
      const lock = await holdBoard(database.url, board.id);
      const answer = move();
      await lock.waiter();
      proxy.cutBefore('COMMIT');
      await lock.release();
      expect(await answer).toMatchObject(unavailable);
    } else {
      proxy.cutBefore(at);
      expect(await move()).toMatchObject(unavailable);
    }
    expect(proxy.waitingToCut).toBe(false);
    expect(await titlesOn(ada, board.id)).toEqual([['a', 'b', 'c'], ['x']]);
  });

  it('writes nothing of a sign-up when the connection is lost half way', async () => {
    const body = account();
    proxy.cutBefore('INSERT INTO sessions');
    expect(await visitor(app.url).send('POST', '/api/signup', body)).toMatchObject(unavailable);
    expect((await visitor(app.url).send('POST', '/api/signup', body)).status).toBe(201);
  });

  it('answers 503 after 5 seconds when the database does not answer', async () => {
    const ada = await signedUp(app.url);
    proxy.silent();
    const started = Date.now();
    expect(await ada.send('GET', '/api/boards')).toMatchObject(unavailable);
    expect(Date.now() - started).toBeGreaterThanOrEqual(4900);
    expect(Date.now() - started).toBeLessThan(6500);
    proxy.up();
    expect((await ada.send('GET', '/api/boards')).status).toBe(200);
  });

  it('answers 503 after 5 seconds when the database is slow, and does not make the change later', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': ['a'], Done: [] });
    const lock = await holdBoard(database.url, board.id);
    const started = Date.now();
    const answer = await ada.send('POST', `/api/cards/${board.cards.a}/move`, { listId: board.lists[1], position: 0 });
    expect(answer).toMatchObject(unavailable);
    expect(Date.now() - started).toBeGreaterThanOrEqual(4900);
    expect(Date.now() - started).toBeLessThan(6500);
    await lock.release();
    expect(await titlesOn(ada, board.id)).toEqual([['a'], []]);
  });
});

/** Makes changes to a board wait, as a slow database would. */
async function holdBoard(databaseUrl: string, boardId: number) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  await client.query('BEGIN');
  await client.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [boardId]);
  return {
    /** Resolves when another connection waits for the board. */
    waiter: () =>
      vi.waitFor(async () => {
        const [row] = await query(databaseUrl, `SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted`);
        expect(row.n).toBeGreaterThan(0);
      }),
    async release() {
      await client.query('ROLLBACK');
      await client.end();
    },
  };
}
