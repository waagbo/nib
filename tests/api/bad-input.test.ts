import { afterAll, beforeAll, expect, test } from 'vitest';
import { client, signedUp, startTestApp, type TestApp } from '../support/app.js';

let testApp: TestApp;
beforeAll(async () => {
  testApp = await startTestApp();
});
afterAll(() => testApp.close());

test('a NUL character in any text field gets 400', async () => {
  const ada = await signedUp(testApp);
  const board = (await ada.request('POST', '/api/boards', { name: 'Launch' })).body;
  const list = (await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'To do' })).body;
  const card = (await ada.request('POST', `/api/lists/${list.id}/cards`, { title: 'Write' })).body;
  const signup = { name: 'Bo', email: 'bo@example.com', password: 'correct horse' };
  const login = { email: 'ada@example.com', password: 'correct horse' };
  const bad = (value: string) => `${value}\u0000`;

  for (const [url, body] of [
    ['/api/signup', { ...signup, name: bad(signup.name) }],
    ['/api/signup', { ...signup, email: 'b\u0000o@example.com' }],
    ['/api/signup', { ...signup, password: bad(signup.password) }],
    ['/api/login', { ...login, email: 'a\u0000da@example.com' }],
    ['/api/login', { ...login, password: bad(login.password) }],
    ['/api/boards', { name: bad('x') }],
    [`/api/boards/${board.id}/lists`, { name: bad('x') }],
    [`/api/lists/${list.id}/cards`, { title: bad('x') }],
    [`/api/cards/${card.id}/move`, { listId: bad(list.id), position: 0 }],
    [`/api/lists/${list.id}/cards`, { title: 'x', description: bad('x') }],
    [`/api/lists/${list.id}/cards`, { title: 'x', assigneeId: bad('x') }],
  ] as const) {
    const answer = await ada.request('POST', url, body);
    expect(answer.status, `${url} ${JSON.stringify(body)}`).toBe(400);
    expect(answer.body).toEqual({ error: expect.any(String) });
  }
  for (const body of [{ title: bad('x') }, { description: bad('x') }, { assigneeId: bad('x') }]) {
    expect((await ada.request('PATCH', `/api/cards/${card.id}`, body)).status, JSON.stringify(body)).toBe(400);
  }
  // The signed-out are still told to log in first.
  expect((await client(testApp).request('POST', '/api/boards', { name: bad('x') })).status).toBe(401);
});
