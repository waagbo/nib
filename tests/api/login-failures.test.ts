import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { startServer, type RunningServer } from '../../src/server/server.js';
import { createTestDatabase } from '../database.js';
import { client, signedUp } from './client.js';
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
afterEach(async () => {
  proxy.up();
  await db.sql('DROP TRIGGER IF EXISTS fault ON sessions');
  await db.sql('DROP TRIGGER IF EXISTS fault ON login_failures');
});
afterAll(async () => {
  await server.close();
  await proxy.close();
  await db.drop();
});

async function loggedIn() {
  const http = await signedUp(server.url);
  const login = (password = http.password) =>
    client(server.url).post('/api/login', { email: http.user.email, password });
  return { http, login };
}

/** Makes every new row of the table run `body` in the database first. */
async function onInsert(table: 'login_failures' | 'sessions', body: string) {
  await db.sql(`CREATE OR REPLACE FUNCTION fault_${table}() RETURNS trigger LANGUAGE plpgsql
    AS $$ BEGIN ${body}; RETURN NEW; END $$`);
  await db.sql(`CREATE TRIGGER fault BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION fault_${table}()`);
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

describe('a right password that could not be logged in', () => {
  test('is not counted as a failed login', async () => {
    const { login } = await loggedIn();
    await onInsert('sessions', `RAISE EXCEPTION 'boom'`);
    // As many as the limit, which is 2 here, and one more.
    for (let i = 0; i < 3; i++) expect((await login()).status).toBe(500);
    await db.sql('DROP TRIGGER fault ON sessions');
    expect((await login()).status).toBe(200);
    expect((await login('wrong horse')).status).toBe(401);
  });

  test('stops counting also when the database was gone and it could not be taken back', async () => {
    const { http, login } = await loggedIn();
    for (let i = 0; i < 2; i++) {
      proxy.cutBefore('INSERT INTO sessions');
      expect((await login()).status).toBe(503);
      await recovers(() => http.get('/api/me'));
    }
    expect((await login()).status).toBe(200);
  });
});

describe('the 5 seconds a login may take of the database', () => {
  test('are for the whole request, not for each step of it', async () => {
    const { login } = await loggedIn();
    await onInsert('login_failures', 'PERFORM pg_sleep(3)');
    await onInsert('sessions', 'PERFORM pg_sleep(3)');
    const started = Date.now();
    const res = await login();
    expect(Date.now() - started).toBeLessThan(5_800);
    expect(res.status).toBe(503);
    expect(res.headers.get('set-cookie')).toBeNull();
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
