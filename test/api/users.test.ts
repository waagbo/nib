import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signUp, startTestApp } from './helpers.ts';

let app: Awaited<ReturnType<typeof startTestApp>>;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => app.stop());

describe('sign-up', () => {
  it('creates the user and logs them in', async () => {
    const client = app.client();
    const created = await client.post('/api/signup', {
      name: 'Grace',
      email: '  Grace@Example.com ',
      password: 'correct horse',
    });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: expect.any(Number), name: 'Grace', email: 'Grace@Example.com' });
    const me = await client.get('/api/me');
    expect(me.status).toBe(200);
    expect(me.body).toEqual(created.body);
  });
});

describe('sign-up input', () => {
  const valid = { name: 'Lin', email: 'lin@example.com', password: '12345678' };

  it.each([
    ['no name', { name: '   ' }],
    ['a name over 100 characters', { name: 'n'.repeat(101) }],
    ['no email', { email: undefined }],
    ['an email without @', { email: 'lin.example.com' }],
    ['a password under 8 characters', { password: '1234567' }],
    ['a password over 200 characters', { password: 'p'.repeat(201) }],
    ['a name that is not text', { name: 7 }],
    ['a character the database cannot hold', { name: 'a\u0000b' }],
  ])('answers 400 for %s', async (_, change) => {
    const response = await app.client().post('/api/signup', { ...valid, ...change });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: expect.any(String) });
  });

  it.each([8, 200])('accepts a password of %i characters', async (size) => {
    const response = await app.client().post('/api/signup', {
      name: 'n'.repeat(100),
      email: `size${size}@example.com`,
      password: 'p'.repeat(size),
    });
    expect(response.status).toBe(201);
  });

  it.each([
    [254, 201],
    [255, 400],
  ])('answers an email of %i characters with %i', async (size, status) => {
    const email = `${'e'.repeat(size - '@example.com'.length)}@example.com`;
    expect((await app.client().post('/api/signup', { ...valid, email })).status).toBe(status);
  });

  it('answers 409 for an email in use, ignoring case', async () => {
    await app.client().post('/api/signup', valid);
    const again = await app.client().post('/api/signup', { ...valid, email: 'LIN@example.com' });
    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: 'That email is already in use' });
  });

  it.each(['[1]', '"text"', 'null', '{broken'])('answers 400 for the body %s', async (body) => {
    expect((await app.client().post('/api/signup', body)).status).toBe(400);
  });
});

describe('login and logout', () => {
  it('logs in by email in any case, and logout ends only that session', async () => {
    const first = await signUp(app);
    const second = app.client();
    const login = await second.post('/api/login', {
      email: ` ${first.user.email.toUpperCase()} `,
      password: 'correct horse',
    });
    expect(login.status).toBe(200);
    expect(login.body).toEqual(first.user);

    const token = second.cookie;
    expect((await second.post('/api/logout')).status).toBe(204);
    second.cookie = token;
    expect((await second.get('/api/me')).status).toBe(401);
    expect((await first.get('/api/me')).status).toBe(200);
  });

  it('answers a wrong email and a wrong password the same way', async () => {
    const { user } = await signUp(app);
    const wrongPassword = await app.client().post('/api/login', { email: user.email, password: 'wrong horse' });
    const wrongEmail = await app.client().post('/api/login', { email: 'no@example.com', password: 'wrong horse' });
    expect(wrongPassword.status).toBe(401);
    expect([wrongEmail.status, wrongEmail.body]).toEqual([401, wrongPassword.body]);
  });
});

describe('sessions', () => {
  let direct: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(async () => {
    direct = await startTestApp({ trustProxy: false });
  });
  afterAll(async () => direct.stop());

  it('sets an HttpOnly, SameSite=Lax cookie for 30 days, Secure only over HTTPS', async () => {
    const response = await direct.client().request(
      'POST',
      '/api/signup',
      { name: 'Kim', email: 'kim@example.com', password: 'correct horse' },
      { 'x-forwarded-proto': 'https' },
    );
    const cookie = response.headers.get('set-cookie')!;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Max-Age=2592000');
    // TRUST_PROXY is off, so the header is not believed.
    expect(cookie).not.toContain('Secure');
  });

  it('stores no session token, and refuses an expired session', async () => {
    const client = await signUp(app);
    const token = client.cookie.split('=')[1]!;
    const stored = await app.schema.query(`SELECT encode(token_hash, 'escape') AS t FROM sessions`);
    expect(stored.map((row) => row.t)).not.toContain(token);

    await app.schema.query(`UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1`, [
      client.user.id,
    ]);
    expect((await client.get('/api/me')).status).toBe(401);
  });
});

describe('behind a trusted proxy', () => {
  it('sets a Secure cookie when the proxy says the request came over HTTPS', async () => {
    const trusted = await startTestApp({ trustProxy: true });
    try {
      const response = await trusted.client().request(
        'POST',
        '/api/signup',
        { name: 'Kim', email: 'kim@example.com', password: 'correct horse' },
        { 'x-forwarded-proto': 'https' },
      );
      expect(response.headers.get('set-cookie')).toContain('Secure');
    } finally {
      await trusted.stop();
    }
  });
});
