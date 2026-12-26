import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase } from '../database.js';
import { databaseProxy } from '../proxy.js';
import { startTestApp, type TestApp, type Visitor } from './harness.js';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let proxy: Awaited<ReturnType<typeof databaseProxy>>;
let app: TestApp;
let visitor: Visitor;
let boardId: number;
beforeAll(async () => {
  database = await createTestDatabase();
  proxy = await databaseProxy(database.url);
  app = await startTestApp({ databaseUrl: proxy.url });
  ({ visitor } = await app.signedUp());
  boardId = (await visitor.post('/api/boards', { name: 'b' })).body.id;
});
afterAll(async () => {
  await app.stop();
  proxy.close();
  await database.drop();
});

const unavailable = { status: 503, body: { error: 'The database cannot be reached. Try again in a moment.' } };

describe('when the database is lost', () => {
  it('answers 503, and works again by itself', async () => {
    proxy.down();
    expect(await visitor.get('/api/boards')).toMatchObject(unavailable);
    expect(await visitor.post('/api/boards', { name: 'c' })).toMatchObject(unavailable);
    proxy.up();
    expect((await visitor.get('/api/boards')).status).toBe(200);
  });

  it('gives up after 10 seconds when no answer comes', async () => {
    await visitor.get('/api/boards');
    proxy.silent();
    const started = Date.now();
    const answer = await visitor.get('/api/boards');
    expect(answer).toMatchObject(unavailable);
    expect(Date.now() - started).toBeGreaterThan(9_000);
    expect(Date.now() - started).toBeLessThan(13_000);
    proxy.up();
    expect((await visitor.get('/api/boards')).status).toBe(200);
  });

  it('saves none of a change that it is lost in the middle of', async () => {
    const list = async (name: string) => (await visitor.post(`/api/boards/${boardId}/lists`, { name })).body.id;
    const [from, to] = [await list('A'), await list('B')];
    const card = (await visitor.post(`/api/lists/${from}/cards`, { title: 'x' })).body;
    proxy.cutAt('SET position');
    expect(await visitor.post(`/api/cards/${card.id}/move`, { listId: to, position: 0 })).toMatchObject(unavailable);
    const lists = (await visitor.get(`/api/boards/${boardId}`)).body.lists;
    expect(lists.map((l: { cards: unknown[] }) => l.cards.length)).toEqual([1, 0]);
    expect((await visitor.post(`/api/cards/${card.id}/move`, { listId: to, position: 0 })).status).toBe(200);
  });

  it('leaves no account behind when it is lost in the middle of a signup', async () => {
    const account = { name: 'Bo', email: 'bo@example.com', password: 'correct horse' };
    proxy.cutAt('INSERT INTO sessions');
    expect(await app.visitor().post('/api/signup', account)).toMatchObject(unavailable);
    expect((await app.visitor().post('/api/signup', account)).status).toBe(201);
  });
});
