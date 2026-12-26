import { describe, expect, test } from 'vitest';
import { useApp } from './harness.js';

const DAY = 24 * 60 * 60 * 1000;
const clock = { time: Date.parse('2027-01-01T12:00:00Z') };
const { request, signUp } = useApp({ now: () => new Date(clock.time) });

const me = (cookie?: string) => request('GET', '/api/me', undefined, cookie);

describe('who am I', () => {
  test('answers 200 with the signed-in user', async () => {
    const ada = await signUp('Ada');

    const response = await me(ada.cookie);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(ada.user);
  });

  test('answers 401 without a session', async () => {
    for (const cookie of [undefined, 'session=made-up']) {
      const response = await me(cookie);

      expect(response.status).toBe(401);
      expect(response.body).toEqual({ error: expect.any(String) });
    }
  });
});

describe('log out', () => {
  test('answers 204, clears the cookie and ends the session on the server', async () => {
    const ada = await signUp();

    const response = await ada.post('/api/logout');

    expect(response.status).toBe(204);
    expect(response.cookies).toEqual([expect.objectContaining({ name: 'session', value: '', path: '/' })]);
    expect((await me(ada.cookie)).status).toBe(401);
    expect((await ada.get('/api/boards')).status).toBe(401);
  });

  test('leaves the same user’s other sessions alone', async () => {
    const ada = await signUp();
    const elsewhere = await request('POST', '/api/login', { email: ada.user.email, password: 'correct horse' });

    await ada.post('/api/logout');

    expect((await me(`session=${elsewhere.cookies[0]!.value}`)).status).toBe(200);
  });

  test('answers 204 when there is no session to end', async () => {
    for (const cookie of [undefined, 'session=made-up']) {
      expect((await request('POST', '/api/logout', undefined, cookie)).status).toBe(204);
    }
  });
});

describe('a session', () => {
  test('works just before 30 days without use, and not after', async () => {
    const ada = await signUp();
    const grace = await signUp();
    const signedUp = clock.time;

    clock.time = signedUp + 30 * DAY - 1000;
    expect((await me(ada.cookie)).status).toBe(200);

    clock.time = signedUp + 30 * DAY;
    expect((await me(grace.cookie)).status).toBe(401);
  });

  test('is renewed, with its cookie, by each use', async () => {
    const ada = await signUp();

    for (const url of ['/api/me', '/api/boards', '/api/me']) {
      clock.time += 29 * DAY;
      const response = await ada.get(url);

      expect(response.status).toBe(200);
      expect(response.cookies).toEqual([
        expect.objectContaining({
          name: 'session',
          value: ada.cookie.slice('session='.length),
          maxAge: 30 * 24 * 60 * 60,
          httpOnly: true,
          sameSite: 'Lax',
          path: '/',
        }),
      ]);
    }

    clock.time += 30 * DAY;
    expect((await ada.get('/api/me')).status).toBe(401);
  });

  test('started by logging in ends the same way', async () => {
    const ada = await signUp();
    const login = await request('POST', '/api/login', { email: ada.user.email, password: 'correct horse' });

    clock.time += 30 * DAY;

    expect((await me(`session=${login.cookies[0]!.value}`)).status).toBe(401);
  });
});
