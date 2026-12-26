import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { freshDatabase, query } from '../database.js';
import { boardWith, newEmail, signedUp, startApp, titlesOn, visitor } from './helpers.js';
import { databaseProxy } from './proxy.js';

const unavailable = { status: 503, body: { error: expect.any(String) } };
const newUser = () => ({ name: 'Ada', email: newEmail(), password: 'correct horse' });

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
      expect(await ada.send('POST', '/api/signup', newUser())).toMatchObject(unavailable);
      expect(await ada.send('POST', '/api/login', newUser())).toMatchObject(unavailable);

      proxy.up();
      // The tables appear without any request asking for them.
      await vi.waitFor(
        async () => {
          const [row] = await query(database.url, `SELECT to_regclass('cards') AS cards`);
          expect(row.cards).toBe('cards');
        },
        { timeout: 4000, interval: 100 },
      );
      expect((await ada.send('POST', '/api/signup', newUser())).status).toBe(201);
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

  it('writes nothing of a card deletion when the connection is lost before the commit', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': ['a', 'b', 'c'] });
    proxy.cutBefore('COMMIT', 'DELETE FROM cards');
    expect(await ada.send('DELETE', `/api/cards/${board.cards.a}`)).toMatchObject(unavailable);
    expect(proxy.waitingToCut).toBe(false);
    expect(await titlesOn(ada, board.id)).toEqual([['a', 'b', 'c']]);
  });

  it.each([
    ['between the list and the positions after it', 'UPDATE lists', 'DELETE FROM lists'],
    ['before the commit', 'COMMIT', 'DELETE FROM lists'],
  ])('writes nothing of a list deletion when the connection is lost %s', async (_, before, after) => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': ['a'], Done: ['x'] });
    proxy.cutBefore(before, after);
    expect(await ada.send('DELETE', `/api/lists/${board.lists[0]}`)).toMatchObject(unavailable);
    expect(proxy.waitingToCut).toBe(false);
    expect(await titlesOn(ada, board.id)).toEqual([['a'], ['x']]);
  });

  it.each([
    ['rename', 'PATCH', { name: 'Release' }, 'UPDATE boards'],
    ['deletion', 'DELETE', undefined, 'DELETE FROM boards'],
  ])('writes nothing of a board %s when the connection is lost before the commit', async (_, method, body, after) => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': ['a'] });
    proxy.cutBefore('COMMIT', after);
    expect(await ada.send(method, `/api/boards/${board.id}`, body)).toMatchObject(unavailable);
    expect(proxy.waitingToCut).toBe(false);
    expect((await ada.send('GET', `/api/boards/${board.id}`)).body.name).toBe('Work');
    expect(await titlesOn(ada, board.id)).toEqual([['a']]);
  });

  it('writes nothing of a list move when the connection is lost before the commit', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': ['a'], Done: ['x'] });
    proxy.cutBefore('COMMIT', 'UPDATE lists');
    expect(await ada.send('PATCH', `/api/lists/${board.lists[0]}`, { position: 1 })).toMatchObject(unavailable);
    expect(proxy.waitingToCut).toBe(false);
    expect(await titlesOn(ada, board.id)).toEqual([['a'], ['x']]);
  });

  it('writes nothing of a card edit when the connection is lost before the commit', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': ['a'] });
    proxy.cutBefore('COMMIT', 'UPDATE cards');
    const change = { title: 'b', description: 'd' };
    expect(await ada.send('PATCH', `/api/cards/${board.cards.a}`, change)).toMatchObject(unavailable);
    expect(proxy.waitingToCut).toBe(false);
    expect(await titlesOn(ada, board.id)).toEqual([['a']]);
  });

  it('keeps the member and their cards when the connection is lost between the removal and the unassigning', async () => {
    const ada = await signedUp(app.url);
    const grace = await signedUp(app.url, 'Grace');
    const board = await boardWith(ada, { 'To do': ['a'] });
    await ada.send('POST', `/api/boards/${board.id}/members`, { email: grace.email });
    await ada.send('PATCH', `/api/cards/${board.cards.a}`, { assigneeId: grace.id });
    proxy.cutBefore('SET assignee_id = NULL', 'DELETE FROM members');
    expect(await ada.send('DELETE', `/api/boards/${board.id}/members/${grace.id}`)).toMatchObject(unavailable);
    expect(proxy.waitingToCut).toBe(false);
    const { body } = await grace.send('GET', `/api/boards/${board.id}`);
    expect(body.members).toHaveLength(2);
    expect(body.lists[0].cards[0].assigneeId).toBe(grace.id);
  });

  it.each([
    ['the last update', 'SET list_id', undefined],
    ['the commit', 'COMMIT', 'SET list_id'],
  ])('writes nothing of a move when the connection is lost before %s', async (_, before, after) => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': ['a', 'b', 'c'], Done: ['x'] });
    proxy.cutBefore(before, after);
    const answer = await ada.send('POST', `/api/cards/${board.cards.a}/move`, { listId: board.lists[1], position: 0 });
    expect(answer).toMatchObject(unavailable);
    expect(proxy.waitingToCut).toBe(false);
    expect(await titlesOn(ada, board.id)).toEqual([['a', 'b', 'c'], ['x']]);
  });

  it.each([
    ['between the board and its first member', 'INSERT INTO members', undefined],
    ['before the commit', 'COMMIT', 'INSERT INTO members'],
  ])('writes nothing of a new board when the connection is lost %s', async (_, before, after) => {
    const ada = await signedUp(app.url);
    const count = async () => (await query(database.url, 'SELECT count(*)::int AS n FROM boards'))[0].n;
    const boards = await count();
    proxy.cutBefore(before, after);
    expect(await ada.send('POST', '/api/boards', { name: 'Half' })).toMatchObject(unavailable);
    expect(proxy.waitingToCut).toBe(false);
    // A board without a member would not show in the API.
    expect(await count()).toBe(boards);
  });

  it.each([
    ['COMMIT', 'INSERT INTO lists'],
    ['INSERT INTO lists', undefined],
  ])('writes nothing of a new list when the connection is lost before %s', async (before, after) => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': [] });
    proxy.cutBefore(before, after);
    expect(await ada.send('POST', `/api/boards/${board.id}/lists`, { name: 'Done' })).toMatchObject(unavailable);
    expect(proxy.waitingToCut).toBe(false);
    expect(await titlesOn(ada, board.id)).toEqual([[]]);
  });

  it.each([
    ['COMMIT', 'INSERT INTO cards'],
    ['INSERT INTO cards', undefined],
  ])('writes nothing of a new card when the connection is lost before %s', async (before, after) => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': ['a'] });
    proxy.cutBefore(before, after);
    expect(await ada.send('POST', `/api/lists/${board.lists[0]}/cards`, { title: 'b' })).toMatchObject(unavailable);
    expect(proxy.waitingToCut).toBe(false);
    expect(await titlesOn(ada, board.id)).toEqual([['a']]);
  });

  it('writes nothing of a sign-up when the connection is lost half way', async () => {
    const body = newUser();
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
    async release() {
      await client.query('ROLLBACK');
      await client.end();
    },
  };
}

describe('a database that is recreated empty while the server runs', () => {
  it('gets its tables again, without a restart', async () => {
    const lost = await freshDatabase();
    const app = await startApp(lost.url);
    try {
      const ada = await signedUp(app.url);
      await lost.recreate();
      const statuses: number[] = [];
      await vi.waitFor(async () => {
        const answer = await visitor(app.url).send('POST', '/api/signup', newUser());
        statuses.push(answer.status);
        expect(answer.status).toBe(201);
      });
      expect(statuses.filter((status) => status !== 201 && status !== 503)).toEqual([]);
      // The old session went with the data.
      expect((await ada.send('GET', '/api/me')).status).toBe(401);
    } finally {
      await app.close();
      await lost.drop();
    }
  });
});
