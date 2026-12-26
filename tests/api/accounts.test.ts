import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './harness.js';

let app: TestApp;
beforeAll(async () => { app = await startTestApp(); });
afterAll(async () => { await app.stop(); });

describe('signing up', () => {
  it('answers 201 with the user and logs them in', async () => {
    const visitor = app.visitor();
    const answer = await visitor.post('/api/signup', { name: 'Ada', email: '  Ada@Example.com ', password: 'correct horse' });
    expect(answer.status).toBe(201);
    expect(answer.body).toEqual({ id: expect.any(Number), name: 'Ada', email: 'ada@example.com' });
    expect((await visitor.get('/api/me')).body).toEqual(answer.body);
  });
});

const ada = { name: 'Ada', email: 'x@example.com', password: 'correct horse' };

describe('what signup accepts', () => {
  it.each([
    ['an empty name', { name: '' }],
    ['a name of only spaces', { name: '   ' }],
    ['a name of 101 characters', { name: 'a'.repeat(101) }],
    ['a name with a NUL character', { name: 'a\u0000b' }],
    ['a name that is not text', { name: 7 }],
    ['an email without @', { email: 'ada.example.com' }],
    ['an email with a space inside', { email: 'a da@example.com' }],
    ['an email of 255 characters', { email: `${'a'.repeat(243)}@example.com` }],
    ['a password of 7 characters', { password: '1234567' }],
    ['a password of 201 characters', { password: 'a'.repeat(201) }],
    ['a missing password', { password: undefined }],
  ])('rejects %s with 400 and a message', async (_what, change) => {
    const answer = await app.visitor().post('/api/signup', { ...ada, ...change });
    expect(answer.status).toBe(400);
    expect(answer.body).toEqual({ error: expect.any(String) });
  });

  it('accepts the longest name, email and password', async () => {
    const answer = await app.visitor().post('/api/signup', {
      name: '😀'.repeat(100),
      email: `${'a'.repeat(242)}@example.com`,
      password: 'a'.repeat(200),
    });
    expect(answer.status).toBe(201);
  });

  it('answers 409 for an email already used, whatever its case', async () => {
    await app.visitor().post('/api/signup', { ...ada, email: 'taken@example.com' });
    const answer = await app.visitor().post('/api/signup', { ...ada, email: ' TAKEN@example.com' });
    expect(answer).toMatchObject({ status: 409, body: { error: expect.any(String) } });
  });

  it('lets only one of two signups at once take an email', async () => {
    const both = await Promise.all([1, 2].map(() => app.visitor().post('/api/signup', { ...ada, email: 'race@example.com' })));
    expect(both.map((answer) => answer.status).sort()).toEqual([201, 409]);
  });

  it.each([
    ['broken JSON', '{"name":', 400],
    ['a body that is not an object', '[1]', 400],
    ['a body that is too large', JSON.stringify({ name: 'a'.repeat(300_000) }), 413],
  ])('answers %s with a JSON error', async (_what, body, status) => {
    const answer = await app.visitor().post('/api/signup', body);
    expect(answer).toMatchObject({ status, body: { error: expect.any(String) } });
  });
});

describe('logging in and out', () => {
  it('logs in with the email in any case and with spaces around it', async () => {
    const { user } = await app.signedUp();
    const visitor = app.visitor();
    const answer = await visitor.post('/api/login', { email: ` ${user.email.toUpperCase()} `, password: 'correct horse' });
    expect(answer).toMatchObject({ status: 200, body: user });
    expect((await visitor.get('/api/me')).status).toBe(200);
  });

  it('logs in with every email that signup accepts', async () => {
    // 142 characters, each emoji one of them.
    const email = `${'😀'.repeat(130)}@example.com`;
    expect((await app.visitor().post('/api/signup', { ...ada, email })).status).toBe(201);
    expect((await app.visitor().post('/api/login', { email, password: ada.password })).status).toBe(200);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const { user } = await app.signedUp();
    const wrong = await app.visitor().post('/api/login', { email: user.email, password: 'wrong horse' });
    const unknown = await app.visitor().post('/api/login', { email: 'nobody@example.com', password: 'wrong horse' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('ends the login on the server at logout', async () => {
    const { visitor } = await app.signedUp();
    const stolen = app.visitor();
    stolen.cookie = visitor.cookie;
    expect((await visitor.post('/api/logout')).status).toBe(204);
    expect((await stolen.get('/api/me')).status).toBe(401);
  });

  it('keeps the cookie from scripts and other sites', async () => {
    const answer = await app.visitor().post('/api/signup', { ...ada, email: 'cookie@example.com' });
    const cookie = answer.headers.get('set-cookie')!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Max-Age=2592000/);
    expect(cookie).not.toMatch(/Secure/);
  });

  it('marks the cookie Secure behind HTTPS', async () => {
    const answer = await app.visitor().request('POST', '/api/signup', { ...ada, email: 'secure@example.com' }, { 'x-forwarded-proto': 'https' });
    expect(answer.headers.get('set-cookie')).toMatch(/Secure/);
    expect(answer.headers.get('strict-transport-security')).toMatch(/max-age/);
  });

  it('answers 401 for a made-up cookie and for none', async () => {
    const visitor = app.visitor();
    expect((await visitor.get('/api/me')).status).toBe(401);
    visitor.cookie = 'session=made-up';
    expect(await visitor.get('/api/me')).toMatchObject({ status: 401, body: { error: expect.any(String) } });
  });
});

describe('what every answer carries', () => {
  it.each(['/api/me', '/api/nothing', '/nothing.js'])('protects the reader of %s', async (path) => {
    const { headers } = await app.visitor().get(path);
    expect(headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('x-frame-options')).toBe('DENY');
    expect(headers.get('referrer-policy')).toBe('no-referrer');
    expect(headers.get('x-powered-by')).toBeNull();
  });

  it.each(['/api/boards/%ZZ', '/api/boards/timeout%ZZ', '/boards/%E0%A4%A'])(
    'answers 400, not a failure of its own, for the address %s',
    async (path) => {
      const { visitor } = await app.signedUp();
      expect(await visitor.get(path)).toMatchObject({ status: 400, body: { error: 'The request could not be read' } });
    },
  );

  it('keeps API answers out of caches', async () => {
    const { visitor } = await app.signedUp();
    expect((await visitor.get('/api/me')).headers.get('cache-control')).toBe('no-store');
  });

  it.each<Record<string, string>>([
    { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' },
    { origin: 'http://evil.example' },
  ])('refuses a change sent from another site (%o)', async (headers) => {
    const { visitor } = await app.signedUp();
    const answer = await visitor.request('POST', '/api/logout', undefined, headers);
    expect(answer.status).toBe(403);
    expect((await visitor.get('/api/me')).status).toBe(200);
  });
});

describe('failed logins', () => {
  let clock = new Date('2027-01-01T10:00:00Z');
  const minutes = (n: number) => { clock = new Date(clock.getTime() + n * 60_000); };
  let limited: TestApp;
  beforeAll(async () => { limited = await startTestApp({ now: () => clock, loginAttemptLimit: 3 }); });
  afterAll(async () => { await limited.stop(); });

  const login = (email: string, password = 'wrong horse') => limited.visitor().post('/api/login', { email, password });

  it('refuses further tries with 429 until 15 minutes have passed', async () => {
    const { user } = await limited.signedUp();
    for (let i = 0; i < 3; i++) expect((await login(user.email)).status).toBe(401);
    minutes(14);
    expect((await login(user.email.toUpperCase(), 'correct horse')).status).toBe(429);
    minutes(1.1);
    expect((await login(user.email, 'correct horse')).status).toBe(200);
  });

  it('does not count successful logins', async () => {
    const { user } = await limited.signedUp();
    for (let i = 0; i < 5; i++) expect((await login(user.email, 'correct horse')).status).toBe(200);
  });

  it('counts an email that has no account in the same way', async () => {
    for (let i = 0; i < 3; i++) await login('ghost@example.com');
    expect((await login('ghost@example.com')).status).toBe(429);
  });

  it('holds the limit against tries sent at once', async () => {
    const { user } = await limited.signedUp();
    const answers = await Promise.all(Array.from({ length: 8 }, () => login(user.email)));
    expect(answers.filter((answer) => answer.status === 401)).toHaveLength(3);
    expect(answers.filter((answer) => answer.status === 429)).toHaveLength(5);
  });

  it('ends a login after 30 days', async () => {
    const { visitor } = await limited.signedUp();
    minutes(30 * 24 * 60 - 1);
    expect((await visitor.get('/api/me')).status).toBe(200);
    minutes(2);
    expect((await visitor.get('/api/me')).status).toBe(401);
  });
});
