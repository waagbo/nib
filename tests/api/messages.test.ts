import { afterAll, beforeAll, expect, test } from 'vitest';
import { client, create, signedUp, startTestApp, type TestApp } from '../support/app.js';

let testApp: TestApp;
beforeAll(async () => {
  testApp = await startTestApp();
});
afterAll(() => testApp.close());

test('a form filled in wrong is answered in words for people', async () => {
  const visitor = client(testApp);
  const signup = { name: 'Bo', email: 'bo@example.com', password: 'correct horse' };
  const ada = await signedUp(testApp);
  const board = await create(ada, '/api/boards', { name: 'Launch' });
  const list = await create(ada, `/api/boards/${board.id}/lists`, { name: 'To do' });

  for (const [by, url, body, error] of [
    [visitor, '/api/signup', { ...signup, name: '   ' }, 'the name can’t be blank'],
    [visitor, '/api/signup', { ...signup, name: 'a'.repeat(101) }, 'the name can have at most 100 characters'],
    [visitor, '/api/signup', { ...signup, email: 'bo' }, 'enter an email address, such as name@example.com'],
    [visitor, '/api/signup', { ...signup, password: 'short' }, 'the password needs at least 8 characters'],
    [visitor, '/api/signup', { ...signup, email: `${'a'.repeat(243)}@example.com` }, 'the email can have at most 254 characters'],
    [visitor, '/api/signup', { ...signup, password: 'a'.repeat(1025) }, 'the password can have at most 1024 characters'],
    [ada, '/api/boards', { name: ' ' }, 'the name can’t be blank'],
    [ada, `/api/boards/${board.id}/members`, { email: ' ' }, 'enter an email address, such as name@example.com'],
    [ada, `/api/lists/${list.id}/cards`, { title: 'a'.repeat(501) }, 'the title can have at most 500 characters'],
    [ada, `/api/lists/${list.id}/cards`, { title: 'x', description: 'a'.repeat(10_001) }, 'the description can have at most 10000 characters'],
    [ada, `/api/lists/${list.id}/cards`, { title: 'x', dueDate: '2027-02-30' }, 'enter a date that exists, or none'],
  ] as const) {
    const answer = await by.request('POST', url, body);
    expect([answer.status, answer.body], `${url} ${JSON.stringify(body)}`).toEqual([400, { error }]);
  }
});
