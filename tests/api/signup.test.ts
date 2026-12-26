import { randomBytes } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { useApp } from './harness.js';

const { request, send } = useApp();

const ada = { name: 'Ada', email: 'Ada@Example.com', password: 'correct horse' };

describe('sign-up', () => {
  test('answers 201 with the user and starts a session', async () => {
    const response = await request('POST', '/api/signup', ada);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: expect.any(Number), name: 'Ada', email: 'Ada@Example.com' });
    const [session] = response.cookies;
    expect(session).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 30 * 24 * 60 * 60 });
    expect(session?.secure).toBeFalsy();

    const boards = await request('GET', '/api/boards', undefined, `${session!.name}=${session!.value}`);
    expect(boards.status).toBe(200);
  });

  test('refuses an email already taken in any letter case', async () => {
    await request('POST', '/api/signup', { ...ada, email: 'grace@example.com' });

    const response = await request('POST', '/api/signup', { ...ada, email: 'GRACE@Example.COM' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: expect.any(String) });
    expect(response.cookies).toEqual([]);
  });

  test('refuses a password under 8 characters and accepts one of exactly 8', async () => {
    const short = await request('POST', '/api/signup', { ...ada, email: 'short@example.com', password: '1234567' });
    expect(short.status).toBe(400);
    expect(short.body).toEqual({ error: expect.any(String) });

    const enough = await request('POST', '/api/signup', { ...ada, email: 'short@example.com', password: '12345678' });
    expect(enough.status).toBe(201);
  });

  test.each([
    ['a missing name', { email: 'a@example.com', password: 'correct horse' }],
    ['a blank name', { ...ada, name: '   ' }],
    ['a name that is not text', { ...ada, name: 7 }],
    ['an email without an @', { ...ada, email: 'nobody' }],
    ['a NUL character', { ...ada, email: 'nul@example.com', name: 'a\u0000b' }],
  ])('refuses %s with 400', async (_, body) => {
    const response = await request('POST', '/api/signup', body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: expect.any(String) });
  });
});

describe('the length of an email', () => {
  const emailOf = (length: number) => `${randomBytes(length).toString('hex').slice(0, length - 12)}@example.com`;

  test('may be up to 254 characters', async () => {
    const response = await request('POST', '/api/signup', { ...ada, email: emailOf(254) });

    expect(response.status).toBe(201);
  });

  test.each([255, 8000])('is refused at %i characters with 400', async (length) => {
    const response = await request('POST', '/api/signup', { ...ada, email: emailOf(length) });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: expect.any(String) });
  });
});

describe('errors', () => {
  test.each([
    ['an unknown route', () => request('GET', '/api/nothing'), 404],
    ['a malformed URL', () => request('GET', '/api/boards/%'), 400],
    ['malformed JSON', () => send('/api/signup', 'application/json', '{"name":'), 400],
    // Another site could send this without the browser asking first.
    ['a body sent as plain text', () => send('/api/signup', 'text/plain', JSON.stringify(ada)), 415],
  ])('for %s have a fitting status and the { error } body', async (_, make, status) => {
    const response = await make();

    expect(response.status).toBe(status);
    expect(response.body).toEqual({ error: expect.any(String) });
  });
});
