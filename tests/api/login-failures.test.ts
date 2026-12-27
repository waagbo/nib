import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { startServer, type RunningServer } from '../../src/server/server.js';
import { createTestDatabase } from '../database.js';
import { client } from './client.js';
import { databaseProxy } from './proxy.js';

let db: Awaited<ReturnType<typeof createTestDatabase>>;
let proxy: Awaited<ReturnType<typeof databaseProxy>>;
let server: RunningServer;

beforeAll(async () => {
  db = await createTestDatabase();
  proxy = await databaseProxy(db.url);
  server = await startServer({ databaseUrl: proxy.url, port: 0, loginFailureLimit: 2 });
  await server.ready;
});
afterEach(() => proxy.up());
afterAll(async () => {
  await server.close();
  await proxy.close();
  await db.drop();
});

let users = 0;
async function loggedIn() {
  const email = `fault${++users}@example.com`;
  const http = client(server.url);
  const res = await http.post('/api/signup', { name: 'Ada', email, password: 'correct horse' });
  expect(res.status).toBe(201);
  const login = (password = 'correct horse') => client(server.url).post('/api/login', { email, password });
  return { http, login };
}

const unavailable = { error: expect.any(String) };

const recovers = (request: () => Promise<{ status: number }>, status = 200) =>
  expect.poll(async () => (await request()).status, { timeout: 15_000, interval: 200 }).toBe(status);

describe('login when the database fails', () => {
  test.each(['INSERT INTO login_failures', 'FROM users', 'INSERT INTO sessions'])(
    'a connection that drops before "%s" gives 503 and no session, and login works again',
    async (query) => {
      const { http, login } = await loggedIn();
      proxy.cutBefore(query);
      const res = await login();
      expect(proxy.waitingToCut).toBe(false);
      expect(res.status).toBe(503);
      expect(res.body).toEqual(unavailable);
      expect(res.headers.get('set-cookie')).toBeNull();
      await recovers(() => http.get('/api/me'));
      expect((await login()).status).toBe(200);
    },
  );

  test('an unreachable database gives 503, and the failures counted before still count', async () => {
    const { http, login } = await loggedIn();
    expect((await login('wrong horse')).status).toBe(401);
    expect((await login('wrong horse')).status).toBe(401);
    proxy.down();
    const res = await login();
    expect(res.status).toBe(503);
    expect(res.body).toEqual(unavailable);
    proxy.up();
    await recovers(() => http.get('/api/me'));
    expect((await login()).status).toBe(429);
  });

  test('a database that never answers gets an error after 5 seconds', async () => {
    const { http, login } = await loggedIn();
    proxy.silent();
    const started = Date.now();
    const res = await login();
    expect(Date.now() - started).toBeLessThan(7_000);
    expect(res.status).toBe(503);
    proxy.up();
    await recovers(() => http.get('/api/me'));
    expect((await login()).status).toBe(200);
  });

  test('an error of the database gives 500', async () => {
    const { login } = await loggedIn();
    await db.sql(`ALTER TABLE login_failures ADD CONSTRAINT fault CHECK (false) NOT VALID`);
    try {
      const res = await login();
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: 'Something went wrong on the server.' });
    } finally {
      await db.sql(`ALTER TABLE login_failures DROP CONSTRAINT fault`);
    }
  });
});

describe('logout when the database fails', () => {
  test('gives 503 and keeps both the cookie and the session, so it can be tried again', async () => {
    const { http } = await loggedIn();
    proxy.cutBefore('DELETE FROM sessions');
    const res = await http.post('/api/logout');
    expect(proxy.waitingToCut).toBe(false);
    expect(res.status).toBe(503);
    expect(res.body).toEqual(unavailable);
    expect(res.headers.get('set-cookie')).toBeNull();
    await recovers(() => http.get('/api/me'));
    expect((await http.post('/api/logout')).status).toBe(204);
    expect((await http.get('/api/me')).status).toBe(401);
  });
});
