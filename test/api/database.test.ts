import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startApp } from '../../src/server/app.ts';
import { addMember, makeBoard, signUp, startTestApp, titles, type TestApp } from './helpers.ts';

let app: TestApp;
afterEach(async () => app.stop());

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const newUser = { name: 'Ada', email: 'ada@example.com', password: 'correct horse' };

describe('a database that is down at start', () => {
  it('answers 503 until the database is there, then works', async () => {
    app = await startTestApp({ proxy: 'down' });
    const response = await app.client().post('/api/signup', newUser);
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ error: expect.any(String) });

    app.proxy.up();
    await app.ready;
    expect((await app.client().post('/api/signup', newUser)).status).toBe(201);
  });
});

describe('a database that fails later', () => {
  beforeEach(async () => {
    app = await startTestApp({ proxy: 'up' });
  });

  it('answers 503 while it is down, and works again when it returns', async () => {
    const ada = await signUp(app);
    app.proxy.down();
    expect((await ada.get('/api/boards')).status).toBe(503);
    expect((await ada.post('/api/boards', { name: 'x' })).status).toBe(503);
    app.proxy.up();
    expect((await ada.get('/api/boards')).body).toEqual([]);
  });

  it('saves nothing in part when the connection drops during a request', async () => {
    await app.schema.query(`CREATE FUNCTION slow() RETURNS trigger LANGUAGE plpgsql
      AS 'BEGIN PERFORM pg_sleep(1); RETURN NEW; END'`);
    await app.schema.query('CREATE TRIGGER slow BEFORE INSERT ON sessions FOR EACH ROW EXECUTE FUNCTION slow()');
    const pending = app.client().post('/api/signup', newUser);
    await sleep(500);
    app.proxy.cut();
    expect((await pending).status).toBe(503);

    await app.schema.query('DROP TRIGGER slow ON sessions');
    // The user was written before the connection dropped, and must not have stayed.
    expect((await app.client().post('/api/signup', newUser)).status).toBe(201);
  });

  it('gives up on a database that does not answer, and recovers', async () => {
    const ada = await signUp(app);
    app.proxy.stall();
    const started = Date.now();
    expect((await ada.get('/api/boards')).status).toBe(503);
    expect(Date.now() - started).toBeLessThan(13_000);
    app.proxy.cut();
    app.proxy.up();
    expect((await ada.get('/api/boards')).status).toBe(200);
  });

  it('gives up after 5 seconds on a new connection that is not answered', async () => {
    const ada = await signUp(app);
    app.proxy.cut();
    app.proxy.stall();
    await sleep(100);
    const started = Date.now();
    expect((await ada.get('/api/boards')).status).toBe(503);
    expect(Date.now() - started).toBeGreaterThan(4_000);
    expect(Date.now() - started).toBeLessThan(8_000);
    app.proxy.cut();
    app.proxy.up();
  });

  it('gives up on a slow query, saving nothing', { timeout: 30_000 }, async () => {
    const ada = await signUp(app);
    await app.schema.query(`CREATE FUNCTION slow() RETURNS trigger LANGUAGE plpgsql
      AS 'BEGIN PERFORM pg_sleep(30); RETURN NEW; END'`);
    await app.schema.query('CREATE TRIGGER slow BEFORE INSERT ON boards FOR EACH ROW EXECUTE FUNCTION slow()');
    expect((await ada.post('/api/boards', { name: 'x' })).status).toBe(503);
    await app.schema.query('DROP TRIGGER slow ON boards');
    expect((await ada.get('/api/boards')).body).toEqual([]);
  });

  it('answers an error from the database, and leaves the order as it was', async () => {
    const ada = await signUp(app);
    const board = await makeBoard(ada, { todo: ['a', 'b'], done: ['x'] });
    // Fails the last statement of a move, after the others have run.
    await app.schema.query(`CREATE FUNCTION fail() RETURNS trigger LANGUAGE plpgsql
      AS 'BEGIN IF NEW.list_id <> OLD.list_id THEN RAISE ''broken''; END IF; RETURN NEW; END'`);
    await app.schema.query('CREATE TRIGGER fail BEFORE UPDATE ON cards FOR EACH ROW EXECUTE FUNCTION fail()');

    const response = await ada.post(`/api/cards/${board.cards.a}/move`, {
      listId: board.lists.done,
      position: 0,
    });
    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: 'Something went wrong on the server' });
    expect(await titles(ada, board.id)).toEqual({ todo: ['a', 'b'], done: ['x'] });
  });
});

describe('a deletion that fails part of the way', () => {
  beforeEach(async () => {
    app = await startTestApp();
    await app.schema.query(`CREATE FUNCTION fail() RETURNS trigger LANGUAGE plpgsql
      AS 'BEGIN RAISE ''broken''; END'`);
  });

  it.each([
    ['of a list, when closing the gap fails', 'UPDATE ON lists', 'lists'],
    ['of a list, when deleting its cards fails', 'DELETE ON cards', 'lists'],
    ['of a board, when deleting its cards fails', 'DELETE ON cards', 'boards'],
    ['of a card, when closing the gap fails', 'UPDATE ON cards', 'cards'],
  ] as const)('%s, leaves everything as it was', async (_what, event, kind) => {
    const ada = await signUp(app);
    const board = await makeBoard(ada, { todo: ['a', 'b'], done: ['x'] });
    await app.schema.query(`CREATE TRIGGER fail BEFORE ${event} FOR EACH ROW EXECUTE FUNCTION fail()`);

    const id = { boards: board.id, lists: board.lists.todo, cards: board.cards.a }[kind];
    expect((await ada.delete(`/api/${kind}/${id}`)).status).toBe(500);
    expect(await titles(ada, board.id)).toEqual({ todo: ['a', 'b'], done: ['x'] });
  });
});

describe('a removal of a member that fails part of the way', () => {
  beforeEach(async () => {
    app = await startTestApp();
    await app.schema.query(`CREATE FUNCTION fail() RETURNS trigger LANGUAGE plpgsql
      AS 'BEGIN RAISE ''broken''; END'`);
  });

  it.each([
    ['when unassigning fails', 'UPDATE ON cards'],
    ['when taking the member off fails', 'DELETE ON board_members'],
  ])('%s, leaves the member and their cards as they were', async (_what, event) => {
    const ada = await signUp(app);
    const bo = await signUp(app, 'Bo');
    const board = await makeBoard(ada, { todo: ['a'] });
    await addMember(ada, board.id, bo.user.email);
    await ada.patch(`/api/cards/${board.cards.a}`, { assigneeId: bo.user.id });
    await app.schema.query(`CREATE TRIGGER fail BEFORE ${event} FOR EACH ROW EXECUTE FUNCTION fail()`);

    expect((await ada.delete(`/api/boards/${board.id}/members/${bo.user.id}`)).status).toBe(500);
    const { body } = await ada.get(`/api/boards/${board.id}`);
    expect(body.members).toEqual([ada.user, bo.user]);
    expect(body.lists[0].cards[0].assigneeId).toBe(bo.user.id);
  });
});

describe('a database that is already prepared', () => {
  it('starts again and keeps the data', async () => {
    app = await startTestApp();
    const ada = await signUp(app);
    const again = await startApp({ databaseUrl: app.schema.url, port: 0, trustProxy: false });
    try {
      await again.ready;
      const response = await fetch(`${again.url}/api/me`, { headers: { cookie: ada.cookie } });
      expect(response.status).toBe(200);
    } finally {
      await again.close();
    }
  });
});
