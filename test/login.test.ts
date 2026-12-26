import { describe, expect, it } from 'vitest';
import { password, register, useServer } from './harness.js';

const server = useServer();

describe('login', () => {
  it('answers with the user and starts a session, without regard to the case of the email', async () => {
    await register(server.app, 'Login@Example.com');
    const c = server.client();

    const login = await c.request('POST', '/api/login', { email: ' login@EXAMPLE.com ', password });
    const me = await c.request('GET', '/api/me');

    expect(login.status).toBe(200);
    expect(login.body).toEqual({ id: expect.any(Number), name: 'Ada', email: 'Login@Example.com' });
    expect(me.body).toEqual(login.body);
  });

  it.each([
    ['a wrong password', 'wrong@example.com', 'wrong horse'],
    ['an email that no user has', 'nobody@example.com', password],
  ])('refuses %s, with the same answer', async (_label, email, attempt) => {
    // Both cases use this user. The second sign-up fails, and that is correct.
    await server.client().request('POST', '/api/signup', { name: 'Ada', email: 'wrong@example.com', password });

    const response = await server.client().request('POST', '/api/login', { email, password: attempt });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'wrong email or password' });
    expect(response.cookies).toEqual([]);
  });

  it.each([
    ['a missing password', { email: 'x@example.com' }],
    ['a number as the password', { email: 'x@example.com', password: 12345678 }],
    ['an email that PostgreSQL cannot store', { email: 'x\0@example.com', password }],
  ])('refuses %s', async (_label, body) => {
    const response = await server.client().request('POST', '/api/login', body);

    expect(response.status).toBe(400);
  });

  it.each([
    [254, 401],
    [255, 400],
  ])('answers an email of %i characters with %i', async (length, status) => {
    const email = `${'a'.repeat(length - '@example.com'.length)}@example.com`;

    const response = await server.client().request('POST', '/api/login', { email, password });

    expect(email).toHaveLength(length);
    expect(response.status).toBe(status);
  });
});

describe('logout', () => {
  it('ends only the session on that device, also for a copy of the cookie', async () => {
    const email = await register(server.app, 'devices@example.com');
    const [laptop, phone] = [server.client(), server.client()];
    const login = await laptop.request('POST', '/api/login', { email, password });
    await phone.request('POST', '/api/login', { email, password });
    const copy = `session=${login.cookies[0]!.value}`;

    const logout = await laptop.request('POST', '/api/logout');
    const replay = await server.app.inject({ method: 'GET', url: '/api/me', headers: { cookie: copy } });

    expect(logout.status).toBe(204);
    expect(logout.cookies).toHaveLength(1);
    expect(logout.cookies[0]).toMatchObject({ name: 'session', value: '', path: '/' });
    expect((await laptop.request('GET', '/api/me')).status).toBe(401);
    expect(replay.statusCode).toBe(401);
    expect((await phone.request('GET', '/api/me')).status).toBe(200);
  });

  it('gets 401 without a session', async () => {
    const response = await server.client().request('POST', '/api/logout');

    expect(response.status).toBe(401);
  });

  it('does not accept the body of a form on another site', async () => {
    const c = await server.signedUp();
    const login = await c.request('POST', '/api/login', { email: c.user.email, password });

    const response = await server.app.inject({
      method: 'POST',
      url: '/api/logout',
      headers: {
        cookie: `session=${login.cookies[0]!.value}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      payload: 'a=b',
    });

    expect(response.statusCode).toBe(415);
  });
});
