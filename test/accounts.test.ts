import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { useServer } from './harness.js';

const server = useServer();

const ada = { name: 'Ada', email: 'Ada@Example.com', password: 'correct horse' };

describe('sign-up', () => {
  it('makes a user and logs the person in', async () => {
    const c = server.client();

    const signup = await c.request('POST', '/api/signup', ada);
    const me = await c.request('GET', '/api/me');

    expect(signup.status).toBe(201);
    expect(signup.body).toEqual({ id: expect.any(Number), name: 'Ada', email: 'Ada@Example.com' });
    expect(me.status).toBe(200);
    expect(me.body).toEqual(signup.body);
  });

  it.each([
    ['of 7 characters', 'a'.repeat(7), 400],
    ['of 8 characters', 'a'.repeat(8), 201],
    ['of 128 characters', 'a'.repeat(128), 201],
    ['of 129 characters', 'a'.repeat(129), 400],
  ])('answers a password %s with %i', async (label, password, status) => {
    const email = `${label.replaceAll(' ', '-')}@example.com`;

    const response = await server.client().request('POST', '/api/signup', { name: 'Ada', email, password });

    expect(response.status).toBe(status);
    if (status === 400) expect(response.body).toEqual({ error: expect.stringContaining('password') });
  });

  it('refuses a registered email, also in a different case', async () => {
    await server.client().request('POST', '/api/signup', { ...ada, email: 'grace@example.com' });

    const again = await server.client().request('POST', '/api/signup', { ...ada, email: 'GRACE@Example.COM' });

    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: 'a user with that email already exists' });
    expect(again.cookies).toEqual([]);
  });

  it.each([
    ['an empty name', { ...ada, name: '   ' }],
    ['a name that is too long', { ...ada, name: 'a'.repeat(101) }],
    ['an email without @', { ...ada, email: 'ada.example.com' }],
    ['a missing password', { name: 'Ada', email: 'x@example.com' }],
    ['a number as the password', { ...ada, password: 1234567890 }],
  ])('refuses %s', async (_label, body) => {
    const response = await server.client().request('POST', '/api/signup', body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: expect.any(String) });
  });

  it('accepts only a JSON body', async () => {
    for (const contentType of ['text/plain', 'application/x-www-form-urlencoded']) {
      const response = await server.app.inject({
        method: 'POST',
        url: '/api/signup',
        headers: { 'content-type': contentType },
        payload: JSON.stringify({ ...ada, email: 'form@example.com' }),
      });

      expect(response.statusCode, contentType).toBe(415);
    }
  });
});

describe('session', () => {
  it('is in a cookie that is HttpOnly and SameSite=Lax', async () => {
    const response = await server
      .client()
      .request('POST', '/api/signup', { ...ada, email: 'cookie@example.com' });

    expect(response.cookies).toHaveLength(1);
    expect(response.cookies[0]).toMatchObject({ name: 'session', httpOnly: true, sameSite: 'Lax', path: '/' });
    // This request came over HTTP.
    expect(response.cookies[0]).not.toHaveProperty('secure');
  });

  it('is stored only as a hash, and so is the password', async () => {
    const c = server.client();
    const response = await c.request('POST', '/api/signup', { ...ada, email: 'hash@example.com' });
    const token = response.cookies[0]!.value;

    const { rows } = await server.db.query('SELECT * FROM sessions WHERE user_id = $1', [response.body.id]);
    const users = await server.db.query('SELECT * FROM users WHERE id = $1', [response.body.id]);

    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).toEqual(createHash('sha256').update(token).digest());
    expect(JSON.stringify(rows[0])).not.toContain(token);
    expect(users.rows[0].password_hash).toMatch(/^scrypt\$/);
    expect(JSON.stringify(users.rows[0])).not.toContain(ada.password);
  });

  it.each([
    ['no cookie', {}],
    ['a cookie that the server did not make', { cookie: 'session=made-up' }],
  ] as [string, Record<string, string>][])('is necessary: %s gets 401', async (_label, headers) => {
    const response = await server.app.inject({ method: 'GET', url: '/api/me', headers });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'you are not logged in' });
  });
});

describe('a sign-up that fails in the server', () => {
  it('keeps no user, and the 500 hides its details', async () => {
    const body = { ...ada, email: 'atomic@example.com' };
    await server.db.query(`
      CREATE FUNCTION fail() RETURNS trigger LANGUAGE plpgsql
        AS $$ BEGIN RAISE EXCEPTION 'secret detail'; END $$;
      CREATE TRIGGER fail BEFORE INSERT ON sessions FOR EACH ROW EXECUTE FUNCTION fail();
    `);

    const failed = await server.client().request('POST', '/api/signup', body);
    await server.db.query('DROP TRIGGER fail ON sessions; DROP FUNCTION fail()');
    const again = await server.client().request('POST', '/api/signup', body);

    expect(failed.status).toBe(500);
    expect(failed.body).toEqual({ error: 'something went wrong' });
    expect(failed.cookies).toEqual([]);
    expect(again.status).toBe(201);
  });
});
