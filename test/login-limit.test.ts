import { beforeEach, describe, expect, it } from 'vitest';
import { password, register, useServer } from './harness.js';

const server = useServer();

const minute = 60_000;
const window = 15 * minute;
const start = Date.parse('2027-03-01T12:00:00Z');

beforeEach(() => server.setTime(start));

async function login(email: string, attempt = password, remoteAddress = '203.0.113.1') {
  const response = await server.app.inject({
    method: 'POST',
    url: '/api/login',
    remoteAddress,
    payload: { email, password: attempt },
  });
  return { status: response.statusCode, body: response.json(), cookies: response.cookies };
}

async function fail(email: string, times: number) {
  const statuses = [];
  for (let i = 0; i < times; i++) statuses.push((await login(email, 'wrong horse')).status);
  return statuses;
}

const tooMany = { error: 'too many failed logins, try again later' };

describe('the limit on failed logins', () => {
  it('accepts the correct password after 9 failures', async () => {
    const email = await register(server.app, 'nine@example.com');
    await fail(email, 9);

    expect((await login(email)).status).toBe(200);
  });

  it('answers 10 failures, and refuses the next attempt, also with the correct password', async () => {
    const email = await register(server.app, 'ten@example.com');

    const statuses = await fail(email, 10);
    const refused = await login(email);

    expect(statuses).toEqual(Array(10).fill(401));
    expect(refused.status).toBe(429);
    expect(refused.body).toEqual(tooMany);
    expect(refused.cookies).toEqual([]);
  });

  it('does not start the count again after a successful login', async () => {
    const email = await register(server.app, 'reset@example.com');
    await fail(email, 9);
    expect((await login(email)).status).toBe(200);

    expect(await fail(email, 2)).toEqual([401, 429]);
  });

  it('removes the failures that are more than 15 minutes old', async () => {
    const rows = async () => {
      const result = await server.db.query(`SELECT email FROM login_failures WHERE email LIKE 'old-%'`);
      return result.rows.map((row) => row.email).sort();
    };
    await fail('old-1@example.com', 1);
    server.setTime(start + 1);
    await fail('old-2@example.com', 1);

    server.setTime(start + window + 1);
    await fail('old-3@example.com', 1);

    expect(await rows()).toEqual(['old-2@example.com', 'old-3@example.com']);
  });

  it('counts an email in each case as one email', async () => {
    const email = await register(server.app, 'case@example.com');
    await fail(email, 5);
    await fail('CASE@Example.com', 5);

    expect((await login('Case@example.com')).status).toBe(429);
  });

  it('is for one email from one client address', async () => {
    const email = await register(server.app, 'pair@example.com');
    const other = await register(server.app, 'other@example.com');
    await fail(email, 10);

    expect((await login(email)).status).toBe(429);
    expect((await login(email, password, '203.0.113.2')).status).toBe(200);
    expect((await login(other)).status).toBe(200);
  });

  it('also applies to an email that no user has', async () => {
    await fail('nobody@example.com', 10);

    expect((await login('nobody@example.com')).body).toEqual(tooMany);
  });

  it('stops when the failures are more than 15 minutes old', async () => {
    const email = await register(server.app, 'window@example.com');
    await fail(email, 10);

    server.setTime(start + window);
    expect((await login(email)).status).toBe(429);
    server.setTime(start + window + 1);
    expect((await login(email)).status).toBe(200);
  });

  it('counts the failures of the last 15 minutes, and not the refused attempts', async () => {
    const email = await register(server.app, 'sliding@example.com');
    await fail(email, 1);
    server.setTime(start + 10 * minute);
    await fail(email, 9);
    await fail(email, 3); // refused

    // The first failure leaves the window, so one more attempt is possible.
    server.setTime(start + window + 1);
    expect(await fail(email, 2)).toEqual([401, 429]);
  });

  it('does not let attempts at the same time go above the limit', async () => {
    const responses = await Promise.all(Array.from({ length: 15 }, () => login('burst@example.com', 'wrong horse')));

    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([...Array(10).fill(401), ...Array(5).fill(429)]);
  });
});
