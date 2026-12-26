import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/server/app.ts';
import { app, db, newAddress, newEmail, request, signUp, useApp } from './helpers.ts';

useApp();

const credentials = () => ({ name: 'Ada', email: newEmail(), password: 'correct horse' });

const post = (url: string, payload: object, address: string, remoteAddress = '127.0.0.1') =>
  app.inject({ method: 'POST', url, payload, remoteAddress, headers: { 'x-forwarded-for': address } });

describe('sign up', () => {
  it('creates the account and logs in', async () => {
    const data = credentials();
    const response = await request('POST', '/api/signup', data);
    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: expect.any(Number), name: 'Ada', email: data.email });
    expect(response.cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 30 * 24 * 3600 });
    expect(response.cookie).not.toHaveProperty('secure');
    const me = await request('GET', '/api/me', undefined, `session=${response.cookie!.value}`);
    expect(me.body).toEqual(response.body);
  });

  it('stores neither the password nor the cookie as they are', async () => {
    const data = credentials();
    const response = await request('POST', '/api/signup', data);
    const users = await db.query('SELECT password_hash FROM users WHERE email = $1', [data.email]);
    expect(users.rows[0].password_hash).toMatch(/^scrypt\$/);
    expect(users.rows[0].password_hash).not.toContain(data.password);
    const sessions = await db.query('SELECT token_hash FROM sessions WHERE user_id = $1', [response.body.id]);
    expect(sessions.rows[0].token_hash.toString('base64url')).not.toBe(response.cookie!.value);
  });

  it('treats capital letters in an email as no difference', async () => {
    const data = credentials();
    await request('POST', '/api/signup', data);
    const again = await request('POST', '/api/signup', { ...data, email: data.email.toUpperCase() });
    expect(again.status).toBe(409);
    const login = await request('POST', '/api/login', { email: data.email.toUpperCase(), password: data.password });
    expect(login.status).toBe(200);
  });

  it.each([
    ['a short password', { password: '1234567' }],
    ['no name', { name: '  ' }],
    ['a long name', { name: 'a'.repeat(101) }],
    ['a bad email', { email: 'nobody' }],
    ['a number for a name', { name: 5 }],
    ['a NUL character', { name: 'a\u0000b' }],
  ])('refuses %s', async (_, change) => {
    const response = await request('POST', '/api/signup', { ...credentials(), ...change });
    expect(response.status).toBe(400);
    expect(response.body.error).toEqual(expect.any(String));
  });

  it('limits sign-ups from one address', async () => {
    const address = newAddress();
    for (let i = 0; i < 10; i++) {
      expect((await post('/api/signup', credentials(), address)).statusCode).toBe(201);
    }
    expect((await post('/api/signup', credentials(), address)).statusCode).toBe(429);
    expect((await post('/api/signup', credentials(), newAddress())).statusCode).toBe(201);
  });

  it('ignores the forwarded address of a client that is not a local proxy', async () => {
    const client = '198.51.100.7';
    for (let i = 0; i < 10; i++) await post('/api/signup', credentials(), newAddress(), client);
    expect((await post('/api/signup', credentials(), newAddress(), client)).statusCode).toBe(429);
  });

  it('marks the cookie Secure when the proxy says the visit was over HTTPS', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/signup',
      payload: credentials(),
      headers: { 'x-forwarded-proto': 'https', 'x-forwarded-for': newAddress() },
    });
    expect(response.cookies[0]).toMatchObject({ secure: true });
  });
});

describe('log in and out', () => {
  it('answers a wrong password and an unknown email alike', async () => {
    const person = await signUp();
    const wrong = await request('POST', '/api/login', { email: person.email, password: 'not the one' });
    const unknown = await request('POST', '/api/login', { email: newEmail(), password: 'not the one' });
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('refuses after 10 failures for one email from one address', async () => {
    const person = await signUp();
    const address = newAddress();
    const login = (password: string, from = address) => post('/api/login', { email: person.email, password }, from);
    // Successful logins do not count.
    for (let i = 0; i < 3; i++) expect((await login('correct horse')).statusCode).toBe(200);
    for (let i = 0; i < 10; i++) expect((await login('wrong')).statusCode).toBe(401);
    expect((await login('correct horse')).statusCode).toBe(429);
    expect((await login('correct horse', newAddress())).statusCode).toBe(200);
  });

  it('counts failures sent at the same moment', async () => {
    const address = newAddress();
    const email = newEmail();
    const responses = await Promise.all(
      Array.from({ length: 15 }, () => post('/api/login', { email, password: 'wrong' }, address)),
    );
    expect(responses.filter((r) => r.statusCode === 429)).toHaveLength(5);
  });

  it('really ends the session on log out', async () => {
    const person = await signUp();
    const out = await person.call('POST', '/api/logout');
    expect(out.status).toBe(204);
    expect((await person.call('GET', '/api/me')).status).toBe(401);
  });

  it('refuses an expired session', async () => {
    const person = await signUp();
    await db.query('UPDATE sessions SET expires_at = now() WHERE user_id = $1', [person.id]);
    expect((await person.call('GET', '/api/me')).status).toBe(401);
  });
});

describe('the server', () => {
  it.each(['application/x-www-form-urlencoded', 'text/plain', 'multipart/form-data; boundary=x'])(
    'refuses a %s body',
    async (type) => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/login',
        headers: { 'content-type': type },
        payload: 'email=a@b.c',
      });
      expect(response.statusCode).toBe(415);
      expect(response.json()).toEqual({ error: 'Send JSON' });
    },
  );

  it('explains broken JSON and unknown addresses', async () => {
    const broken = await app.inject({
      method: 'POST',
      url: '/api/login',
      headers: { 'content-type': 'application/json' },
      payload: '{',
    });
    expect(broken.statusCode).toBe(400);
    expect(broken.json().error).toEqual(expect.any(String));
    expect((await request('GET', '/api/nothing')).body).toEqual({ error: 'Not found' });
  });

  it('tells browsers not to cache or frame', async () => {
    const response = await request('GET', '/api/me');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
  });

  it('keeps the data when it starts again', async () => {
    const person = await signUp();
    const { migrate } = await import('../../src/server/db.ts');
    await migrate(db);
    const second = await buildApp({ db });
    const me = await second.inject({ url: '/api/me', headers: { cookie: person.cookie } });
    expect(me.statusCode).toBe(200);
    await second.close();
  });
});
