import { afterAll, beforeAll, expect, test } from 'vitest';
import { client, signedUp, startTestApp, type TestApp } from '../support/app.js';

let testApp: TestApp;
beforeAll(async () => {
  testApp = await startTestApp();
});
afterAll(() => testApp.close());

const password = 'correct horse';
const email = (length: number) => `${'a'.repeat(length - '@example.com'.length)}@example.com`;
const post = async (url: string, body: object) => (await client(testApp).request('POST', url, body)).status;

test('sign-up takes a name of 100, an email of 254 and a password of 1024 characters, and no more', async () => {
  const good = { name: 'Bo', email: 'bo@example.com', password };
  expect(await post('/api/signup', { ...good, name: 'n'.repeat(101) })).toBe(400);
  expect(await post('/api/signup', { ...good, email: email(255) })).toBe(400);
  expect(await post('/api/signup', { ...good, password: 'p'.repeat(1025) })).toBe(400);
  expect(await post('/api/signup', { name: 'n'.repeat(100), email: email(254), password: 'p'.repeat(1024) })).toBe(201);
});

test('login takes an email of 254 and a password of 1024 characters, and no more', async () => {
  // 401 means the request was read and checked.
  expect(await post('/api/login', { email: email(254), password: 'p'.repeat(1024) })).not.toBe(400);
  expect(await post('/api/login', { email: email(255), password })).toBe(400);
  expect(await post('/api/login', { email: 'x@example.com', password: 'p'.repeat(1025) })).toBe(400);
});

test('board and list names take 100 characters, card titles 500, and no more', async () => {
  const ada = await signedUp(testApp);
  const add = (url: string, body: object) => ada.request('POST', url, body);

  const board = await add('/api/boards', { name: 'b'.repeat(100) });
  expect(board.status).toBe(201);
  expect((await add('/api/boards', { name: 'b'.repeat(101) })).status).toBe(400);

  const list = await add(`/api/boards/${board.body.id}/lists`, { name: 'l'.repeat(100) });
  expect(list.status).toBe(201);
  expect((await add(`/api/boards/${board.body.id}/lists`, { name: 'l'.repeat(101) })).status).toBe(400);

  expect((await add(`/api/lists/${list.body.id}/cards`, { title: 'c'.repeat(500) })).status).toBe(201);
  expect((await add(`/api/lists/${list.body.id}/cards`, { title: 'c'.repeat(501) })).status).toBe(400);
});

test('names, emails and titles are saved without the spaces around them', async () => {
  const visitor = client(testApp);
  const user = await visitor.request('POST', '/api/signup', { name: '  Cy  ', email: '  cy@example.com ', password });
  expect(user.body).toMatchObject({ name: 'Cy', email: 'cy@example.com' });
  expect(await post('/api/login', { email: ' cy@example.com  ', password })).toBe(200);

  const board = await visitor.request('POST', '/api/boards', { name: ' Launch ' });
  expect(board.body.name).toBe('Launch');
  const list = await visitor.request('POST', `/api/boards/${board.body.id}/lists`, { name: ' To do ' });
  expect(list.body.name).toBe('To do');
  const card = await visitor.request('POST', `/api/lists/${list.body.id}/cards`, { title: ' Write ' });
  expect(card.body.title).toBe('Write');
});

test('logging out without being logged in answers 204', async () => {
  expect(await post('/api/logout', {})).toBe(204);
  expect((await client(testApp).request('POST', '/api/logout')).status).toBe(204);
});
