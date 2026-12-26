import { afterAll, beforeAll, expect, test } from 'vitest';
import { client, signedUp, startTestApp, type TestApp } from '../support/app.js';

let testApp: TestApp;
beforeAll(async () => {
  testApp = await startTestApp();
  await signedUp(testApp, 'ada@example.com');
});
afterAll(() => testApp.close());

const password = 'correct horse';

test('logging in ignores the case of the email and answers 200 with the user', async () => {
  const ada = client(testApp);
  const login = await ada.request('POST', '/api/login', { email: 'ADA@Example.com', password });
  expect(login.status).toBe(200);
  expect(login.body).toEqual({ id: expect.any(String), name: 'Ada', email: 'ada@example.com' });
  expect((await ada.request('GET', '/api/me')).status).toBe(200);
});

test('a wrong password and an unknown email get the same 401', async () => {
  const visitor = client(testApp);
  const wrong = await visitor.request('POST', '/api/login', { email: 'ada@example.com', password: 'wrong horse' });
  const unknown = await visitor.request('POST', '/api/login', { email: 'nobody@example.com', password });
  expect(wrong.status).toBe(401);
  expect(unknown.status).toBe(401);
  expect(wrong.body).toEqual({ error: 'wrong email or password' });
  expect(unknown.body).toEqual(wrong.body);
});

test('logging out answers 204 and ends the session itself, not only the cookie', async () => {
  const ada = client(testApp);
  await ada.request('POST', '/api/login', { email: 'ada@example.com', password });
  const stolen = ada.cookie;

  const logout = await ada.request('POST', '/api/logout');
  expect(logout.status).toBe(204);
  expect(ada.cookie).toBeUndefined();

  ada.cookie = stolen;
  const me = await ada.request('GET', '/api/me');
  expect(me.status).toBe(401);
  expect(me.body).toEqual({ error: 'not logged in' });
});

test('me answers 401 without a session or with a made-up one', async () => {
  const visitor = client(testApp);
  expect((await visitor.request('GET', '/api/me')).status).toBe(401);
  visitor.cookie = 'session=made-up';
  expect((await visitor.request('GET', '/api/me')).status).toBe(401);
});
