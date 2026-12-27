import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { startServer, type RunningServer } from '../../src/server/server.js';
import { createTestDatabase } from '../database.js';
import { client } from './client.js';

let db: Awaited<ReturnType<typeof createTestDatabase>>;
let behindProxy: RunningServer;
let direct: RunningServer;

beforeAll(async () => {
  db = await createTestDatabase();
  behindProxy = await startServer({ databaseUrl: db.url, port: 0, trustProxy: true, loginFailureLimit: 1 });
  direct = await startServer({ databaseUrl: db.url, port: 0, loginFailureLimit: 1 });
  await Promise.all([behindProxy.ready, direct.ready]);
});
afterAll(async () => {
  await behindProxy.close();
  await direct.close();
  await db.drop();
});

/** A wrong login, sent with what a proxy would add. */
const fail = async (server: RunningServer, email: string, forwardedFor: string) =>
  (
    await client(server.url).request('POST', '/api/login', { email, password: 'wrong horse' }, {
      'x-forwarded-for': forwardedFor,
    })
  ).status;

/** The session cookie that a sign-up and a login set, and what clears it. */
async function cookies(server: RunningServer, email: string, proto: string) {
  const http = client(server.url);
  const headers = { 'x-forwarded-proto': proto };
  const body = { name: 'Ada', email, password: 'correct horse' };
  const answers = [
    await http.request('POST', '/api/signup', body, headers),
    await http.request('POST', '/api/login', body, headers),
    await http.request('POST', '/api/logout', undefined, headers),
  ];
  expect(answers.map((res) => res.status)).toEqual([201, 200, 204]);
  return answers.map((res) => res.headers.get('set-cookie')!);
}

describe('with TRUST_PROXY on', () => {
  test('failed logins are counted for the address the proxy names', async () => {
    expect(await fail(behindProxy, 'a@example.com', '203.0.113.1')).toBe(401);
    expect(await fail(behindProxy, 'a@example.com', '203.0.113.1')).toBe(429);
    expect(await fail(behindProxy, 'a@example.com', '203.0.113.2')).toBe(401);
  });

  test('only the address the proxy added counts, not those the sender claims', async () => {
    expect(await fail(behindProxy, 'b@example.com', '198.51.100.1, 203.0.113.9')).toBe(401);
    expect(await fail(behindProxy, 'b@example.com', '198.51.100.2, 203.0.113.9')).toBe(429);
  });

  test('the cookie is Secure when the proxy says HTTPS', async () => {
    for (const cookie of await cookies(behindProxy, 'c@example.com', 'https')) expect(cookie).toMatch(/; Secure/);
    for (const cookie of await cookies(behindProxy, 'd@example.com', 'http')) expect(cookie).not.toMatch(/Secure/);
  });
});

describe('with TRUST_PROXY off', () => {
  test('the proxy headers are ignored', async () => {
    expect(await fail(direct, 'e@example.com', '203.0.113.1')).toBe(401);
    expect(await fail(direct, 'e@example.com', '203.0.113.2')).toBe(429);
    for (const cookie of await cookies(direct, 'f@example.com', 'https')) expect(cookie).not.toMatch(/Secure/);
  });
});
