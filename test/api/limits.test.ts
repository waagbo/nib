import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLimit } from '../../src/server/users/limits.ts';
import { type Client, signUp, startTestApp, type TestApp } from './helpers.ts';

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => app.stop());

const MINUTE = 60_000;
/** Stops the clock the limits count by; timers and the database go on. */
beforeEach(() => void vi.useFakeTimers({ toFake: ['performance'] }));
afterEach(() => void vi.useRealTimers());
const pass = (ms: number) => vi.advanceTimersByTime(ms);

const logIn = (client: Client, email: string, password = 'wrong horse') =>
  client.post('/api/login', { email, password });

async function fail(client: Client, email: string, times: number) {
  for (let i = 0; i < times; i++) expect((await logIn(client, email)).status).toBe(401);
}

describe('failed logins', () => {
  it('holds back the 11th login, also with the right password', async () => {
    const { user } = await signUp(app);
    const client = app.client();
    await fail(client, user.email, 10);

    const eleventh = await logIn(client, user.email, 'correct horse');

    expect(eleventh.status).toBe(429);
    expect(eleventh.body).toEqual({ error: 'Too many failed logins, try again in 15 minutes' });
    expect(eleventh.headers.get('set-cookie')).toBeNull();
  });

  it('holds back neither another email nor another address', async () => {
    const { user } = await signUp(app);
    const other = await signUp(app);
    const client = app.client();
    await fail(client, user.email, 10);

    expect((await logIn(client, other.user.email, 'correct horse')).status).toBe(200);
    expect((await logIn(app.client(), user.email, 'correct horse')).status).toBe(200);
  });

  it('lets the address try again when the 15 minutes have passed', async () => {
    const { user } = await signUp(app);
    const client = app.client();
    await fail(client, user.email, 10);

    pass(14 * MINUTE);
    const held = await logIn(client, user.email, 'correct horse');
    expect(held.body).toEqual({ error: 'Too many failed logins, try again in 1 minute' });

    pass(MINUTE - 1);
    expect((await logIn(client, user.email, 'correct horse')).status).toBe(429);

    // The refused attempts have not made the wait longer.
    pass(1);
    expect((await logIn(client, user.email, 'correct horse')).status).toBe(200);
  });

  it('counts each failure for 15 minutes of its own', async () => {
    const { user } = await signUp(app);
    const client = app.client();
    await fail(client, user.email, 1);
    pass(10 * MINUTE);
    await fail(client, user.email, 9);

    pass(5 * MINUTE);
    await fail(client, user.email, 1);
    expect((await logIn(client, user.email, 'correct horse')).status).toBe(429);
  });

  it('keeps the earlier failures after a successful login', async () => {
    const { user } = await signUp(app);
    const client = app.client();
    await fail(client, user.email, 9);
    expect((await logIn(client, user.email, 'correct horse')).status).toBe(200);
    await fail(client, user.email, 1);

    expect((await logIn(client, user.email, 'correct horse')).status).toBe(429);
  });

  it('counts the email trimmed and ignoring case, as the user is found', async () => {
    const client = app.client();
    await client.post('/api/signup', { name: 'Iris', email: 'iris@example.com', password: 'correct horse' });
    // PostgreSQL reads each of these as iris@example.com; JavaScript reads the dotted I differently.
    const spellings = ['iris@example.com', ' IRIS@example.com ', 'Iris@Example.COM', '\u0130ris@example.com'];
    for (let i = 0; i < 10; i++) expect((await logIn(client, spellings[i % 4]!)).status).toBe(401);

    for (const spelling of spellings) {
      expect((await logIn(client, spelling, 'correct horse')).status).toBe(429);
    }
  });

  it('counts an email that nobody has like any other', async () => {
    const client = app.client();
    await fail(client, 'nobody@example.com', 10);
    expect((await logIn(client, 'nobody@example.com')).status).toBe(429);
  });

  it('cannot be passed by attempts sent at the same moment', async () => {
    const { user } = await signUp(app);
    const client = app.client();

    const answers = await Promise.all(Array.from({ length: 30 }, () => logIn(client, user.email)));

    const statuses = answers.map((answer) => answer.status).sort();
    expect(statuses).toEqual([...Array(10).fill(401), ...Array(20).fill(429)]);
  });

  it('counts an attempt before its password is checked', async () => {
    const { user } = await signUp(app);
    const client = app.client();

    const guesses = Array.from({ length: 10 }, () => logIn(client, user.email));
    // Sent while those are still being checked.
    await new Promise((resolve) => setTimeout(resolve, 40));
    const right = await logIn(client, user.email, 'correct horse');

    expect(right.status).toBe(429);
    expect((await Promise.all(guesses)).map((answer) => answer.status)).toEqual(Array(10).fill(401));
  });

  it('counts no successful login, and no request without a password', async () => {
    const { user } = await signUp(app);
    const client = app.client();
    for (let i = 0; i < 11; i++) expect((await logIn(client, user.email, 'correct horse')).status).toBe(200);
    for (let i = 0; i < 11; i++) expect((await client.post('/api/login', { email: user.email })).status).toBe(400);
    await fail(client, user.email, 10);
  });
});

describe('a failure of the server', () => {
  it('is not counted as a sign-up', async () => {
    const broken = await startTestApp();
    try {
      const client = broken.client();
      await broken.schema.query('ALTER TABLE sessions RENAME TO sessions_away');
      for (let i = 0; i < 11; i++) expect((await register(client)).status).toBeGreaterThan(499);

      await broken.schema.query('ALTER TABLE sessions_away RENAME TO sessions');
      for (let i = 0; i < 10; i++) expect((await register(client)).status).toBe(201);
    } finally {
      await broken.stop();
    }
  });

  it('is not counted as a failed login', async () => {
    const broken = await startTestApp();
    try {
      const { user } = await signUp(broken);
      const client = broken.client();
      await broken.schema.query('ALTER TABLE sessions RENAME TO sessions_away');
      for (let i = 0; i < 11; i++) expect((await logIn(client, user.email, 'correct horse')).status).toBeGreaterThan(499);

      await broken.schema.query('ALTER TABLE sessions_away RENAME TO sessions');
      await fail(client, user.email, 10);
    } finally {
      await broken.stop();
    }
  });
});

let emails = 0;
const newSignUp = () => ({ name: 'Sam', email: `sam${++emails}@example.com`, password: 'correct horse' });
const register = (client: Client, body: object = newSignUp()) => client.post('/api/signup', body);

describe('sign-ups', () => {
  it('holds back the 11th from one address, until the hour has passed', async () => {
    const client = app.client();
    for (let i = 0; i < 10; i++) expect((await register(client)).status).toBe(201);

    const eleventh = newSignUp();
    const held = await register(client, eleventh);
    expect(held.status).toBe(429);
    expect(held.body).toEqual({ error: 'Too many sign-ups from your address, try again in 60 minutes' });
    expect((await register(app.client())).status).toBe(201);

    pass(60 * MINUTE - 1);
    expect((await register(client, eleventh)).status).toBe(429);
    pass(1);
    // Nothing was saved for it, so the email is still free.
    expect((await register(client, eleventh)).status).toBe(201);
  });

  it('counts an email in use, so that it cannot be asked about without end', async () => {
    const taken = newSignUp();
    await register(app.client(), taken);
    const client = app.client();
    for (let i = 0; i < 10; i++) expect((await register(client, taken)).status).toBe(409);
    expect((await register(client, taken)).status).toBe(429);
  });

  it('does not count input that is refused', async () => {
    const client = app.client();
    for (let i = 0; i < 11; i++) expect((await register(client, { ...newSignUp(), password: 'short' })).status).toBe(400);
    for (let i = 0; i < 10; i++) expect((await register(client)).status).toBe(201);
  });

  it('cannot be passed by sign-ups sent at the same moment', async () => {
    const client = app.client();
    const answers = await Promise.all(Array.from({ length: 25 }, () => register(client)));
    const statuses = answers.map((answer) => answer.status).sort();
    expect(statuses).toEqual([...Array(10).fill(201), ...Array(15).fill(429)]);
  });
});

describe('the counted address', () => {
  /** Sends a header as written, where a client has one that a trusted proxy would have sent. */
  const from = (target: TestApp, forwarded: string) => Object.assign(target.client(), { address: forwarded });

  it('is that of the connection when no proxy is trusted, whatever headers say', async () => {
    const direct = await startTestApp({ trustProxy: false });
    try {
      for (let i = 0; i < 10; i++) expect((await register(from(direct, `192.0.2.${i}`))).status).toBe(201);
      const held = await from(direct, '192.0.2.200').request('POST', '/api/signup', newSignUp(), {
        forwarded: 'for=192.0.2.201',
        'x-real-ip': '192.0.2.202',
      });
      expect(held.status).toBe(429);

      const { email } = newSignUp();
      for (let i = 0; i < 10; i++) expect((await logIn(from(direct, `192.0.2.${i}`), email)).status).toBe(401);
      expect((await logIn(from(direct, '192.0.2.200'), email)).status).toBe(429);
    } finally {
      await direct.stop();
    }
  });

  it('is the last one behind a trusted proxy, which a client cannot choose', async () => {
    // The proxy adds the address it saw after whatever the client sent itself.
    const through = (chosen: string) => from(app, `${chosen}, 198.51.100.7`);
    for (let i = 0; i < 10; i++) expect((await register(through(`192.0.2.${i}`))).status).toBe(201);

    expect((await register(through('192.0.2.200'))).status).toBe(429);
    expect((await register(from(app, '198.51.100.7'))).status).toBe(429);
    expect((await register(from(app, '198.51.100.8'))).status).toBe(201);
  });
});

// Memory does not show over HTTP, so this asks the counter itself how much it holds.
describe('the memory for counting', () => {
  it('is given back when the attempts are old, or were not counted after all', () => {
    const limit = createLimit(10, 15 * MINUTE, 'Too many');
    for (let i = 0; i < 1000; i++) limit.take('192.0.2.1', `guess${i}@example.com`);
    expect(limit.size).toBe(1000);

    pass(15 * MINUTE);
    const takeBack = limit.take('192.0.2.1', 'ada@example.com');
    expect(limit.size).toBe(1);

    takeBack();
    expect(limit.size).toBe(0);
  });

  it('is not held for long by a key that is used again and again', () => {
    const limit = createLimit(10, 15 * MINUTE, 'Too many');
    limit.take('busy');
    for (let i = 0; i < 100; i++) limit.take(`once${i}`);
    pass(10 * MINUTE);
    limit.take('busy');

    pass(5 * MINUTE);
    limit.take('busy');
    expect(limit.size).toBe(1);
  });
});
