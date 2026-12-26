import { describe, expect, test } from 'vitest';
import { useApp } from './helpers.ts';

const { client, clock } = useApp();

describe('sign-up', () => {
  test('a new User is logged in at once', async () => {
    const c = client();
    const signup = await c.request('POST', '/api/signup', {
      name: 'Ada', email: 'Ada@Example.com', password: 'correct horse',
    });
    expect(signup.status).toBe(201);
    expect(signup.body).toEqual({ id: expect.any(Number), name: 'Ada', email: 'ada@example.com' });
    expect(signup.setCookie).toContain('HttpOnly');
    expect(signup.setCookie).toContain('SameSite=Lax');
    expect(signup.setCookie).not.toContain('Secure');
    expect((await c.request('GET', '/api/me')).body).toEqual(signup.body);
  });
});

describe('login and logout', () => {
  test('the email ignores letter case', async () => {
    await client().request('POST', '/api/signup', { name: 'Bo', email: 'bo@example.com', password: 'correct horse' });
    const c = client();
    const login = await c.request('POST', '/api/login', { email: 'BO@example.COM', password: 'correct horse' });
    expect(login.status).toBe(200);
    expect(login.body).toEqual({ id: expect.any(Number), name: 'Bo', email: 'bo@example.com' });
    expect((await c.request('GET', '/api/me')).status).toBe(200);
  });

  test('a wrong password and an unknown email get the same answer', async () => {
    const wrong = await client().request('POST', '/api/login', { email: 'bo@example.com', password: 'wrong horse' });
    const unknown = await client().request('POST', '/api/login', { email: 'nobody@example.com', password: 'wrong horse' });
    expect(wrong.status).toBe(401);
    expect(unknown).toEqual(wrong);
  });

  test('after logout, the old session cookie gets 401', async () => {
    const c = client();
    await c.request('POST', '/api/login', { email: 'bo@example.com', password: 'correct horse' });
    const old = c.cookie;
    expect((await c.request('POST', '/api/logout')).status).toBe(204);
    c.cookie = old;
    expect((await c.request('GET', '/api/me')).status).toBe(401);
  });

  test('a session stops 30 days after login', async () => {
    const c = client();
    await c.request('POST', '/api/login', { email: 'bo@example.com', password: 'correct horse' });
    const start = clock.now;
    clock.now = new Date(start.getTime() + 30 * 24 * 3600_000 - 1000);
    expect((await c.request('GET', '/api/me')).status).toBe(200);
    clock.now = new Date(start.getTime() + 30 * 24 * 3600_000 + 1000);
    expect((await c.request('GET', '/api/me')).status).toBe(401);
    clock.now = start;
  });

  test('the cookie is Secure when the request uses HTTPS', async () => {
    const c = client({ https: true });
    const login = await c.request('POST', '/api/login', { email: 'bo@example.com', password: 'correct horse' });
    expect(login.setCookie).toContain('Secure');
  });
});

describe('failed logins', () => {
  const attempt = (password: string, address = '10.0.0.1', email = 'cy@example.com') =>
    client({ address }).request('POST', '/api/login', { email, password });

  test('after 10 in 15 minutes for one email and address, the next login is refused', async () => {
    await client().request('POST', '/api/signup', { name: 'Cy', email: 'cy@example.com', password: 'correct horse' });
    for (let i = 0; i < 10; i++) expect((await attempt('wrong horse')).status).toBe(401);

    expect((await attempt('correct horse')).status).toBe(429);
    expect((await attempt('correct horse', '10.0.0.1', 'CY@example.com')).status).toBe(429);
    expect((await attempt('correct horse', '10.0.0.2')).status).toBe(200);

    clock.now = new Date(clock.now.getTime() + 15 * 60_000);
    expect((await attempt('correct horse')).status).toBe(200);
  });

  test('a successful login is not a failed login', async () => {
    for (let i = 0; i < 11; i++) expect((await attempt('correct horse', '10.0.0.3')).status).toBe(200);
  });

  test('logins at the same time cannot pass the limit', async () => {
    const results = await Promise.all(Array.from({ length: 25 }, () => attempt('wrong horse', '10.0.0.4')));
    expect(results.filter((r) => r.status === 401)).toHaveLength(10);
  });
});

describe('sign-up rules', () => {
  const valid = { name: 'Di', email: 'di@example.com', password: '12345678' };

  test.each([
    ['a password of 7 characters', { password: '1234567' }],
    ['a blank name', { name: '   ' }],
    ['a name of 101 characters', { name: 'x'.repeat(101) }],
    ['a name that is a number', { name: 5 }],
    ['an email without @', { email: 'di.example.com' }],
  ])('refuses %s', async (_, change) => {
    const response = await client().request('POST', '/api/signup', { ...valid, ...change });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: expect.any(String) });
  });

  test('refuses a second User with the same email', async () => {
    expect((await client().request('POST', '/api/signup', valid)).status).toBe(201);
    const second = await client().request('POST', '/api/signup', { ...valid, email: 'DI@example.com' });
    expect(second.status).toBe(409);
  });
});
