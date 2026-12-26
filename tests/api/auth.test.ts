import { describe, expect, it } from 'vitest';
import { migrate } from '../../src/server/db.js';
import { context, newAddress, request, signup, useApp } from './setup.js';

useApp();

const account = { name: 'Ada', email: 'ada@example.com', password: 'password123' };
const post = (url: string, body: unknown, remoteAddress = newAddress()) =>
  request('POST', url, { body, remoteAddress });

describe('sign up', () => {
  it('creates the account and logs in', async () => {
    const response = await post('/api/signup', account);
    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: expect.any(Number), name: 'Ada', email: 'ada@example.com' });
    expect((await request('GET', '/api/me', { cookie: response.cookie })).body).toEqual(response.body);
  });

  it('keeps one account per email, whatever the capitals', async () => {
    const response = await post('/api/signup', { ...account, email: 'ADA@Example.com' });
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: 'That email already has an account' });
  });

  it.each([
    [{ password: 'short77' }, 'Password must have at least 8 characters'],
    [{ name: '  ' }, 'Name is required'],
    [{ name: 'x'.repeat(101) }, 'Name can be at most 100 characters'],
    [{ email: 'nobody' }, 'That is not an email address'],
    [{ email: undefined }, 'Email is required'],
    [{ name: 'a\0b' }, 'Name has a character that is not allowed'],
  ])('refuses %j', async (change, error) => {
    const response = await post('/api/signup', { ...account, email: 'new@example.com', ...change });
    expect(response).toMatchObject({ status: 400, body: { error } });
  });

  it('stores a hash of the password and of the session token', async () => {
    const person = await signup();
    const users = await context.db.query('SELECT password_hash FROM users');
    const sessions = await context.db.query('SELECT token_hash FROM sessions');
    expect(JSON.stringify(users.rows)).not.toContain('password123');
    expect(JSON.stringify(sessions.rows)).not.toContain(person.cookie.split('=')[1]);
  });

  it('limits sign-ups from one address', async () => {
    const address = newAddress();
    for (let i = 0; i < 20; i++) {
      const response = await post('/api/signup', { ...account, email: `n${i}@example.com` }, address);
      expect(response.status).toBe(201);
    }
    const next = { ...account, email: 'n20@example.com' };
    expect((await post('/api/signup', next, address)).status).toBe(429);
    expect((await post('/api/signup', next)).status).toBe(201);
    context.time += 60 * 60_000 + 1;
    expect((await post('/api/signup', { ...next, email: 'n21@example.com' }, address)).status).toBe(201);
  });
});

describe('log in and out', () => {
  it('accepts the email in any capitals', async () => {
    const person = await signup();
    const response = await post('/api/login', { email: person.email.toUpperCase(), password: 'password123' });
    expect(response.status).toBe(200);
    expect(response.body.id).toBe(person.id);
  });

  it('says the same for a wrong password and an unknown email', async () => {
    const person = await signup();
    const wrong = await post('/api/login', { email: person.email, password: 'wrong-password' });
    const unknown = await post('/api/login', { email: 'no@example.com', password: 'wrong-password' });
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('ends the session on the server', async () => {
    const person = await signup();
    expect((await person.post('/api/logout')).status).toBe(204);
    expect((await person.get('/api/me')).status).toBe(401);
  });

  it('ends a session after 30 days', async () => {
    const person = await signup();
    const { rows } = await context.db.query(
      `SELECT extract(epoch FROM expires_at - now())::float AS seconds FROM sessions WHERE user_id = $1`,
      [person.id],
    );
    expect(rows[0].seconds / 86400).toBeCloseTo(30, 2);
    await context.db.query('UPDATE sessions SET expires_at = now() WHERE user_id = $1', [person.id]);
    expect((await person.get('/api/me')).status).toBe(401);
  });

  it('sets an HttpOnly, SameSite=Lax cookie, Secure over HTTPS only', async () => {
    const person = await signup();
    const login = { email: person.email, password: 'password123' };
    const plain = String((await post('/api/login', login)).headers['set-cookie']);
    expect(plain).toContain('HttpOnly');
    expect(plain).toContain('SameSite=Lax');
    expect(plain).toContain('Max-Age=2592000');
    expect(plain).not.toContain('Secure');
    const proxied = await request('POST', '/api/login', {
      body: login,
      headers: { 'x-forwarded-proto': 'https' },
    });
    expect(String(proxied.headers['set-cookie'])).toContain('Secure');
  });

  it('refuses after 10 failures for one email from one address, for 15 minutes', async () => {
    const person = await signup();
    const address = newAddress();
    const attempt = (password: string, email = person.email, from = address) =>
      post('/api/login', { email, password }, from);
    // Successful logins do not count.
    expect((await attempt('password123')).status).toBe(200);
    for (let i = 0; i < 10; i++) expect((await attempt('wrong-password')).status).toBe(401);
    expect((await attempt('password123')).status).toBe(429);
    expect((await attempt('password123', person.email.toUpperCase())).status).toBe(429);
    expect((await attempt('password123', person.email, newAddress())).status).toBe(200);
    expect((await attempt('wrong-password', 'other@example.com')).status).toBe(401);
    context.time += 15 * 60_000 + 1;
    expect((await attempt('password123')).status).toBe(200);
  });

  it('counts every spelling that reaches the same account together', async () => {
    await post('/api/signup', { ...account, email: 'iris@example.com' });
    const address = newAddress();
    const attempt = (email: string, password: string) => post('/api/login', { email, password }, address);
    for (let i = 0; i < 10; i++) await attempt('iris@example.com', 'wrong-password');
    // The database reads a dotted capital I as an i. JavaScript does not.
    expect((await attempt('\u0130ris@example.com', 'password123')).status).toBe(429);
  });

  it('holds the limit when the attempts arrive together', async () => {
    const address = newAddress();
    const responses = await Promise.all(
      Array.from({ length: 30 }, () =>
        post('/api/login', { email: 'burst@example.com', password: 'wrong-password' }, address),
      ),
    );
    expect(responses.filter((r) => r.status === 401)).toHaveLength(10);
    expect(responses.filter((r) => r.status === 429)).toHaveLength(20);
  });
});

describe('every request', () => {
  it.each(['application/x-www-form-urlencoded', 'text/plain', 'multipart/form-data; boundary=x'])(
    'refuses a %s body',
    async (type) => {
      const response = await context.app.inject({
        method: 'POST',
        url: '/api/login',
        headers: { 'content-type': type },
        payload: 'email=a@b&password=x',
      });
      expect(response.statusCode).toBe(415);
      expect(response.json()).toHaveProperty('error');
    },
  );

  it('answers bad JSON, a missing body and an unknown path with an error', async () => {
    const broken = await request('POST', '/api/login', {
      body: '{',
      headers: { 'content-type': 'application/json' },
    });
    expect(broken.status).toBe(400);
    expect(await request('POST', '/api/login')).toMatchObject({ status: 400 });
    expect(await request('GET', '/api/nothing')).toMatchObject({ status: 404, body: { error: 'Not found' } });
  });

  it('can prepare the tables again without harm', async () => {
    await expect(migrate(context.db)).resolves.toBeUndefined();
  });
});
