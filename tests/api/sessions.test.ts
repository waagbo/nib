import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { client, signedUp, startTestApp, type TestApp } from '../support/app.js';

const minute = 60 * 1000;
const day = 24 * 60 * minute;

let clock = Date.parse('2027-01-01T12:00:00Z');
let testApp: TestApp;
beforeAll(async () => {
  testApp = await startTestApp({ now: () => clock });
  await signedUp(testApp, 'ada@example.com');
});
afterAll(() => testApp.close());

const password = 'correct horse';
const login = (email: string, secret = password) =>
  client(testApp).request('POST', '/api/login', { email, password: secret });
const fail = async (email: string, times: number) => {
  for (let i = 0; i < times; i++) expect((await login(email, 'wrong horse')).status).toBe(401);
};
async function session() {
  const ada = client(testApp);
  await ada.request('POST', '/api/login', { email: 'ada@example.com', password });
  return ada;
}

test('a session works until just before 30 days, and not from then on', async () => {
  const [justBefore, exactly, after] = [await session(), await session(), await session()];
  clock += 30 * day - 1;
  expect((await justBefore.request('GET', '/api/me')).status).toBe(200);
  clock += 1;
  expect((await exactly.request('GET', '/api/me')).status).toBe(401);
  clock += 1;
  expect((await after.request('GET', '/api/me')).status).toBe(401);
});

test('logging in clears away sessions that have expired', async () => {
  await session();
  clock += 31 * day;
  await session();

  // Looked up in the database: an expired session answers 401 whether or not it is still there.
  const database = new pg.Client({ connectionString: testApp.databaseUrl });
  await database.connect();
  const stored = await database.query('select count(*)::int as count from sessions');
  await database.end();
  expect(stored.rows[0].count).toBe(1);
});

test('after 9 failed logins the right password works, and does not count towards the 10', async () => {
  await signedUp(testApp, 'bo@example.com');
  await fail('bo@example.com', 9);
  expect((await login('bo@example.com')).status).toBe(200);
  await fail('bo@example.com', 1);
  expect((await login('bo@example.com')).status).toBe(429);
});

test('clearing out old failures keeps the recent ones', async () => {
  await signedUp(testApp, 'cy@example.com');
  clock += 15 * minute;
  await fail('old@example.com', 10); // Starts a fresh round of clearing out.
  clock += 14 * minute;
  await fail('cy@example.com', 10);
  clock += minute; // The next round is due: the old failures go, these stay.
  expect((await login('cy@example.com')).status).toBe(429);
  await fail('old@example.com', 1);
});

test('the first entry of x-forwarded-proto says whether the cookie is Secure', async () => {
  for (const [header, secure] of [
    ['https, http', true],
    ['https,http', true],
    ['http, https', false],
  ] as const) {
    const answer = await testApp.app.inject({
      method: 'POST',
      url: '/api/login',
      headers: { 'x-forwarded-proto': header },
      payload: { email: 'ada@example.com', password },
    });
    expect(Boolean(answer.cookies.find((c) => c.name === 'session')!.secure), header).toBe(secure);
  }
});
