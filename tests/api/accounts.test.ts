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

const ada = { name: 'Ada', email: 'Ada@Example.com', password: 'correct horse' };

describe('sign-up', () => {
  test('creates the user, answers it and logs them in', async () => {
    const http = client(server.url);
    const res = await http.post('/api/signup', ada);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(String), name: 'Ada', email: 'Ada@Example.com' });
    const me = await http.get('/api/me');
    expect(me.status).toBe(200);
    expect(me.body).toEqual(res.body);
  });

  test('keeps the session in an HttpOnly, SameSite=Lax cookie for 30 days', async () => {
    const res = await client(server.url).post('/api/signup', { ...ada, email: 'cookie@example.com' });
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toMatch(/; HttpOnly/);
    expect(cookie).toMatch(/; SameSite=Lax/);
    expect(cookie).toMatch(/; Max-Age=2592000/);
    expect(cookie).not.toMatch(/Secure/);
  });

  test('says that an email is taken, ignoring case', async () => {
    const res = await client(server.url).post('/api/signup', { ...ada, email: 'ada@example.COM' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'That email is already taken.' });
  });

  test('gives one user when the same email signs up twice at once', async () => {
    const body = { ...ada, email: 'twice@example.com' };
    const results = await Promise.all([1, 2].map(() => client(server.url).post('/api/signup', body)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  test.each([
    ['a password of 7 characters', { password: '1234567' }, 'The password needs at least 8 characters.'],
    ['an empty name', { name: '  ' }, 'Enter your name.'],
    ['an email without @', { email: 'ada' }, 'Enter a valid email address.'],
    ['a missing password', { password: undefined }, 'The password needs at least 8 characters.'],
    ['a NUL character', { name: 'a\u0000b' }, 'Enter your name.'],
  ])('refuses %s', async (_label, change, error) => {
    const res = await client(server.url).post('/api/signup', { ...ada, email: 'new@example.com', ...change });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error });
  });

  test('accepts a password of exactly 8 characters', async () => {
    const res = await client(server.url).post('/api/signup', { ...ada, email: 'eight@example.com', password: '12345678' });
    expect(res.status).toBe(201);
  });
});

describe('GET /api/me', () => {
  test('answers 401 without a session', async () => {
    const res = await client(server.url).get('/api/me');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  test('answers 401 for a made-up session', async () => {
    const res = await client(server.url).request('GET', '/api/me', undefined, { cookie: 'session=made-up' });
    expect(res.status).toBe(401);
  });

  test('answers 401 once the 30 days are over', async () => {
    const http = await signedUp(server.url);
    await db.sql(`UPDATE sessions SET expires_at = now() - interval '1 second'`);
    expect((await http.get('/api/me')).status).toBe(401);
  });
});

describe('every answer', () => {
  test('carries security headers, and API answers are not cached', async () => {
    const res = await client(server.url).get('/api/me');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('same-origin');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  test('is not cached either when the path is written in another way', async () => {
    const res = await client(server.url).get('/%61pi/me');
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  test.each(['text/plain', 'application/x-www-form-urlencoded'])('refuses a %s body', async (type) => {
    const res = await client(server.url).request('POST', '/api/signup', 'name=x', { 'content-type': type });
    expect(res.status).toBe(415);
    expect(res.body).toEqual({ error: 'The request body must be JSON.' });
  });

  test('has { error } for broken JSON and unknown requests', async () => {
    const broken = await client(server.url).request('POST', '/api/signup', '{', {});
    expect(broken.status).toBe(400);
    expect(broken.body).toEqual({ error: expect.any(String) });
    const unknown = await client(server.url).get('/api/nothing');
    expect(unknown.status).toBe(404);
    expect(unknown.body).toEqual({ error: expect.any(String) });
  });
});
