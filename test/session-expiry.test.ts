import { describe, expect, it } from 'vitest';
import { useServer } from './harness.js';

const server = useServer();

const day = 24 * 60 * 60 * 1000;
const thirtyDays = 30 * day;
const start = Date.parse('2027-03-01T12:00:00Z');

async function loggedIn() {
  server.setTime(start);
  return server.signedUp();
}

describe('a session', () => {
  it('works after 30 days without use', async () => {
    const c = await loggedIn();

    server.setTime(start + thirtyDays);

    expect((await c.request('GET', '/api/me')).status).toBe(200);
  });

  it.each(['/api/me', '/api/boards'])('stops after more than 30 days without use: %s', async (url) => {
    const c = await loggedIn();

    server.setTime(start + thirtyDays + 1);

    expect((await c.request('GET', url)).status).toBe(401);
  });

  it.each(['/api/me', '/api/boards'])('starts its 30 days again at each use: %s', async (url) => {
    const c = await loggedIn();
    server.setTime(start + 20 * day);
    await c.request('GET', url);

    server.setTime(start + 20 * day + thirtyDays);
    expect((await c.request('GET', '/api/me')).status).toBe(200);
    server.setTime(start + 20 * day + 2 * thirtyDays + 1);
    expect((await c.request('GET', '/api/me')).status).toBe(401);
  });

  it('keeps its cookie for 30 days after the last use, also when the browser closes', async () => {
    const c = await loggedIn();
    const login = await c.request('POST', '/api/login', { email: c.user.email, password: 'correct horse' });

    // A cookie with no Max-Age goes away when the browser closes.
    expect(login.cookies[0]).toMatchObject({ name: 'session', maxAge: 30 * 24 * 60 * 60 });
    for (const url of ['/api/me', '/api/boards']) {
      const used = await c.request('GET', url);
      expect(used.cookies, url).toEqual([login.cookies[0]]);
    }
  });
});
