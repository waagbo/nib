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

/** A user who has signed up. The tests log in with clients of their own. */
async function user() {
  const { user, password } = await signedUp(server.url);
  return { ...user, password };
}

const login = (email: unknown, password: unknown, http = client(server.url)) =>
  http.post('/api/login', { email, password });

describe('login', () => {
  test('answers 200 with the user and logs them in, ignoring the case of the email', async () => {
    const { id, email } = await user();
    const http = client(server.url);
    const res = await login(`  ${email.toUpperCase()} `, 'correct horse', http);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id, name: 'Ada', email });
    expect((await http.get('/api/me')).body).toEqual(res.body);
    expect(res.headers.get('set-cookie')).toMatch(/; Max-Age=2592000.*; HttpOnly.*; SameSite=Lax/);
  });

  test('accepts an email of 254 characters', async () => {
    const email = `${'a'.repeat(249)}@b.se`;
    expect(email).toHaveLength(254);
    await signedUp(server.url, 'Ada', email);
    expect((await login(email, 'correct horse')).status).toBe(200);
  });

  test('gives the same 401 for a wrong email and a wrong password', async () => {
    const { email } = await user();
    const wrongPassword = await login(email, 'correct horsf');
    const wrongEmail = await login('nobody@example.com', 'correct horse');
    const tooLong = await login(`${'a'.repeat(250)}@b.se`, 'correct horse');
    for (const res of [wrongPassword, wrongEmail, tooLong]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: 'Wrong email or password.' });
      expect(res.headers.get('set-cookie')).toBeNull();
    }
  });

  test.each([
    ['no email', { password: 'correct horse' }],
    ['an empty password', { email: 'a@b.se', password: '' }],
    ['a NUL character', { email: 'a\u0000@b.se', password: 'correct horse' }],
    ['a password that is not text', { email: 'a@b.se', password: 12345678 }],
  ])('answers 400 for %s', async (_label, body) => {
    const res = await client(server.url).post('/api/login', body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Enter your email and password.' });
  });
});

describe('logout', () => {
  test('ends the session on the server and clears the cookie', async () => {
    const { email } = await user();
    const http = client(server.url);
    const res = await login(email, 'correct horse', http);
    const cookie = res.headers.get('set-cookie')!.split(';')[0]!;

    const out = await http.post('/api/logout');
    expect(out.status).toBe(204);
    expect(out.headers.get('set-cookie')).toMatch(/^session=;.*Expires=Thu, 01 Jan 1970/);
    // The old cookie, kept by someone, is worth nothing.
    const replay = await client(server.url).request('GET', '/api/me', undefined, { cookie });
    expect(replay.status).toBe(401);
  });

  test('leaves the other sessions of the user', async () => {
    const { email } = await user();
    const [here, there] = [client(server.url), client(server.url)];
    await login(email, 'correct horse', here);
    await login(email, 'correct horse', there);
    await here.post('/api/logout');
    expect((await there.get('/api/me')).status).toBe(200);
  });

  test('for another user than the cookie is of deletes nothing and keeps the cookie', async () => {
    const [ada, other] = [await user(), await user()];
    const http = client(server.url);
    await login(other.email, 'correct horse', http);

    const out = await http.request('POST', '/api/logout', undefined, { 'x-user-id': ada.id });
    expect(out.status).toBe(204);
    expect(out.headers.get('set-cookie')).toBeNull();
    expect((await http.get('/api/me')).body.id).toBe(other.id);
  });

  test('for the user of the cookie ends that session', async () => {
    const ada = await user();
    const http = client(server.url);
    await login(ada.email, 'correct horse', http);
    const out = await http.request('POST', '/api/logout', undefined, { 'x-user-id': ada.id });
    expect(out.headers.get('set-cookie')).toMatch(/^session=;/);
    expect((await http.get('/api/me')).status).toBe(401);
  });

  test('answers 204 without a session, so it can be tried again', async () => {
    expect((await client(server.url).post('/api/logout')).status).toBe(204);
  });
});

describe('a request that says which user it is for', () => {
  test('is answered 401 when the session is of another user, and changes nothing', async () => {
    const [ada, other] = [await user(), await user()];
    const http = client(server.url);
    await login(ada.email, 'correct horse', http);
    const as = (id: string) => ({ 'x-user-id': id });

    expect((await http.request('GET', '/api/me', undefined, as(ada.id))).status).toBe(200);
    const refused = await http.request('POST', '/api/boards', { name: 'Work' }, as(other.id));
    expect(refused.status).toBe(401);
    expect(refused.body).toEqual({ error: 'You are not logged in.' });
    expect((await http.get('/api/boards')).body).toEqual([]);
  });
});
