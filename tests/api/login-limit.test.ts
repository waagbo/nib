import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { startServer, type RunningServer } from '../../src/server/server.js';
import { createTestDatabase } from '../database.js';
import { client, signedUp } from './client.js';

let db: Awaited<ReturnType<typeof createTestDatabase>>;
let server: RunningServer;

beforeAll(async () => {
  db = await createTestDatabase();
  server = await startServer({ databaseUrl: db.url, port: 0 });
  await server.ready;
});
afterAll(async () => {
  await server.close();
  await db.drop();
});

const user = async () => (await signedUp(server.url)).user.email;

const login = (email: string, password = 'wrong horse', url = server.url) =>
  client(url).post('/api/login', { email, password });
const right = (email: string) => login(email, 'correct horse');

/** Fails this many logins, one after another, and answers their statuses. */
async function fail(times: number, email: string) {
  const statuses: number[] = [];
  for (let i = 0; i < times; i++) statuses.push((await login(email)).status);
  return statuses;
}

describe('after 10 failed logins in 15 minutes', () => {
  test('the 10th is still answered 401, the next one 429, also with the right password', async () => {
    const email = await user();
    expect(await fail(10, email)).toEqual(Array(10).fill(401));
    for (const res of [await login(email), await right(email)]) {
      expect(res.status).toBe(429);
      expect(res.body).toEqual({ error: 'Too many failed logins. Try again later.' });
      expect(res.headers.get('set-cookie')).toBeNull();
    }
  });

  test('the right password is still accepted after 9', async () => {
    const email = await user();
    await fail(9, email);
    expect((await right(email)).status).toBe(200);
    // A login that succeeded is not a failure: there is room for one more.
    expect(await fail(2, email)).toEqual([401, 429]);
  });

  test('counts an email however it is written, and only that email', async () => {
    const [email, other] = [await user(), await user()];
    await fail(5, email);
    await fail(5, ` ${email.toUpperCase()}`);
    expect((await right(email)).status).toBe(429);
    expect((await right(other)).status).toBe(200);
  });

  test('counts an email that no user has in the same way', async () => {
    expect(await fail(11, 'nobody@example.com')).toEqual([...Array(10).fill(401), 429]);
  });

  test.each([
    ['14 minutes 50 seconds', 429],
    ['15 minutes', 401],
  ])('a failure %s old: the next answer is %i', async (age, status) => {
    const email = await user();
    await fail(10, email);
    await db.sql(`UPDATE login_failures SET attempted_at = now() - interval '${age}'`);
    expect((await login(email)).status).toBe(status);
  });

  test('rows that no longer count are removed', async () => {
    const email = await user();
    await fail(2, email);
    await db.sql(`UPDATE login_failures SET attempted_at = now() - interval '15 minutes'`);
    await fail(1, await user());
    // Nothing in the API shows the table, so this once the test looks at it.
    expect((await db.sql('SELECT count(*)::int AS count FROM login_failures')).rows).toEqual([{ count: 1 }]);
  });

  test('parallel failed logins cannot get past the limit', async () => {
    const email = await user();
    const statuses = await Promise.all(Array.from({ length: 30 }, async () => (await login(email)).status));
    expect(statuses.filter((status) => status === 401)).toHaveLength(10);
    expect(statuses.filter((status) => status === 429)).toHaveLength(20);
  });

  test('the count survives a restart, and the number can be changed', async () => {
    const email = await user();
    await fail(3, email);
    const restarted = await startServer({ databaseUrl: db.url, port: 0, loginFailureLimit: 4 });
    try {
      await restarted.ready;
      expect((await login(email, 'wrong horse', restarted.url)).status).toBe(401);
      expect((await login(email, 'correct horse', restarted.url)).status).toBe(429);
    } finally {
      await restarted.close();
    }
  });
});
