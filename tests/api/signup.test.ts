import { afterAll, beforeAll, expect, test } from 'vitest';
import { client, startTestApp, type TestApp } from '../support/app.js';

let testApp: TestApp;
beforeAll(async () => {
  testApp = await startTestApp();
});
afterAll(() => testApp.close());

test('signing up answers 201 with the user and logs them in', async () => {
  const ada = client(testApp);
  const signup = await ada.request('POST', '/api/signup', {
    name: 'Ada',
    email: 'Ada@example.com',
    password: 'correct horse',
  });
  expect(signup.status).toBe(201);
  expect(signup.body).toEqual({ id: expect.any(String), name: 'Ada', email: 'Ada@example.com' });

  const me = await ada.request('GET', '/api/me');
  expect(me.status).toBe(200);
  expect(me.body).toEqual(signup.body);
});
