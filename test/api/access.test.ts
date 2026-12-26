import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeBoard, signUp, startTestApp, titles, type TestApp } from './helpers.ts';

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => app.stop());

describe('a user who is not a member', () => {
  it('gets 404 for the board and everything on it, and changes nothing', async () => {
    const ada = await signUp(app);
    const eve = await signUp(app, 'Eve');
    const board = await makeBoard(ada, { todo: ['a'] });
    const own = await makeBoard(eve, { mine: ['m'] });

    const answers = [
      await eve.get(`/api/boards/${board.id}`),
      await eve.post(`/api/boards/${board.id}/lists`, { name: 'x' }),
      await eve.post(`/api/lists/${board.lists.todo}/cards`, { title: 'x' }),
      await eve.post(`/api/cards/${board.cards.a}/move`, { listId: board.lists.todo, position: 0 }),
      await eve.post(`/api/cards/${board.cards.a}/move`, { listId: own.lists.mine, position: 0 }),
    ];
    expect(answers.map((a) => a.status)).toEqual([404, 404, 404, 404, 404]);
    expect((await eve.get('/api/boards')).body.map((b: any) => b.id)).toEqual([own.id]);

    // Nor can a member's card be pulled onto, or pushed from, another board.
    const push = await eve.post(`/api/cards/${own.cards.m}/move`, { listId: board.lists.todo, position: 0 });
    expect(push.status).toBe(400);
    expect(await titles(ada, board.id)).toEqual({ todo: ['a'] });
  });

  it.each(['999999', 'abc', '99999999999', '-1'])('gets 404 for the board id %s', async (id) => {
    const eve = await signUp(app, 'Eve');
    expect((await eve.get(`/api/boards/${id}`)).status).toBe(404);
  });
});

it.each([
  ['2147483647', 404],
  ['2147483648', 404],
])('the id %s is not found, and no error', async (id, status) => {
  const eve = await signUp(app, 'Eve');
  expect((await eve.get(`/api/boards/${id}`)).status).toBe(status);
  const move = await eve.post(`/api/cards/${id}/move`, { listId: 1, position: 0 });
  expect(move.status).toBe(status);
});

describe('without a session', () => {
  it.each([
    ['GET', '/api/me'],
    ['GET', '/api/boards'],
    ['POST', '/api/boards'],
    ['GET', '/api/boards/1'],
    ['POST', '/api/boards/1/lists'],
    ['POST', '/api/lists/1/cards'],
    ['POST', '/api/cards/1/move'],
    ['PATCH', '/api/boards/1'],
    ['DELETE', '/api/boards/1'],
    ['PATCH', '/api/lists/1'],
    ['DELETE', '/api/lists/1'],
  ])('%s %s answers 401', async (method, path) => {
    const response = await app.client().request(method, path, method === 'POST' || method === 'PATCH' ? {} : undefined);
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: expect.any(String) });
  });

  it('can still log out', async () => {
    expect((await app.client().post('/api/logout')).status).toBe(204);
  });
});

describe('requests a browser could be tricked into', () => {
  it.each([
    [{ origin: 'https://evil.example' }],
    [{ origin: 'null' }],
    [{ 'sec-fetch-site': 'cross-site' }],
    [{ 'sec-fetch-site': 'same-site' }],
  ] as Record<string, string>[][])('refuses a change with %o', async (headers) => {
    const ada = await signUp(app);
    const response = await ada.request('POST', '/api/boards', { name: 'x' }, headers);
    expect(response.status).toBe(403);
    expect((await ada.get('/api/boards')).body).toEqual([]);
  });

  it('refuses it also when the address is written in another way', async () => {
    const ada = await signUp(app);
    const headers = { origin: 'https://evil.example' };
    expect((await ada.request('POST', '/%61pi/logout', undefined, headers)).status).toBe(403);
    expect((await ada.get('/api/me')).status).toBe(200);
  });

  it.each(['PATCH', 'DELETE'])('refuses a %s of a board from another origin', async (method) => {
    const ada = await signUp(app);
    const board = await makeBoard(ada, {});
    const body = method === 'PATCH' ? { name: 'x' } : undefined;
    const headers = { origin: 'https://evil.example' };
    expect((await ada.request(method, `/api/boards/${board.id}`, body, headers)).status).toBe(403);
    expect((await ada.get(`/api/boards/${board.id}`)).body.name).toBe('Work');
  });

  it('allows a change from its own origin', async () => {
    const ada = await signUp(app);
    const response = await ada.request('POST', '/api/boards', { name: 'x' }, { origin: ada.baseUrl });
    expect(response.status).toBe(201);
  });

  it.each(['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x'])(
    'refuses a body of type %s',
    async (type) => {
      const ada = await signUp(app);
      const response = await ada.request('POST', '/api/boards', '{"name":"x"}', { 'content-type': type });
      expect(response.status).toBe(415);
      expect(response.body).toEqual({ error: 'The body must be JSON' });
    },
  );
});
