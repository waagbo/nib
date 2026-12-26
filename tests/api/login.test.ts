import { beforeAll, describe, expect, test } from 'vitest';
import { useApp } from './harness.js';

const { request } = useApp();

const password = 'correct horse';
let ada: { id: number; name: string; email: string };

beforeAll(async () => {
  ada = (await request('POST', '/api/signup', { name: 'Ada', email: 'Ada@Example.com', password })).body;
});

const logIn = (email: string, secret: string) => request('POST', '/api/login', { email, password: secret });

describe('log in', () => {
  test.each(['Ada@Example.com', 'ada@example.com', ' ADA@EXAMPLE.COM '])(
    'with %j answers 200 with the user and starts a session',
    async (email) => {
      const response = await logIn(email, password);

      expect(response.status).toBe(200);
      expect(response.body).toEqual(ada);
      const [session] = response.cookies;
      expect(session).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 30 * 24 * 60 * 60 });
      const boards = await request('GET', '/api/boards', undefined, `${session!.name}=${session!.value}`);
      expect(boards.status).toBe(200);
    },
  );

  test('gives a wrong password and an unknown email the same 401', async () => {
    const wrong = await logIn('ada@example.com', 'wrong horse');
    const unknown = await logIn('nobody@example.com', password);

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
    expect(wrong.body).toEqual({ error: expect.any(String) });
    expect([...wrong.cookies, ...unknown.cookies]).toEqual([]);
  });

  // Without the same hashing for both, an unknown email would answer many times faster.
  test('takes about as long for an unknown email as for a wrong password', async () => {
    const time = async (email: string) => {
      const start = performance.now();
      await logIn(email, 'wrong horse');
      return performance.now() - start;
    };
    const median = (times: number[]) => times.sort((a, b) => a - b)[Math.floor(times.length / 2)]!;

    // Taking turns, so that a busy moment weighs on both alike.
    const knownTimes: number[] = [];
    const unknownTimes: number[] = [];
    for (let i = 0; i < 5; i++) {
      knownTimes.push(await time('ada@example.com'));
      unknownTimes.push(await time('nobody-else@example.com'));
    }
    const known = median(knownTimes);
    const unknown = median(unknownTimes);

    expect(unknown).toBeGreaterThan(known / 2);
    expect(unknown).toBeLessThan(known * 2);
  });

  test('takes a password of half a million characters, as sign-up does', async () => {
    const long = 'x'.repeat(500_000);
    await request('POST', '/api/signup', { name: 'Grace', email: 'grace@example.com', password: long });

    expect((await logIn('grace@example.com', long)).status).toBe(200);
    expect((await logIn('grace@example.com', `${long}y`)).status).toBe(401);
    expect((await logIn('grace@example.com', 'x'.repeat(2 ** 20))).status).toBe(413);
  });

  test('takes an email of 254 characters', async () => {
    const email = `${'x'.repeat(242)}@example.com`;
    expect(email).toHaveLength(254);
    await request('POST', '/api/signup', { name: 'Long', email, password });

    expect((await logIn(email, password)).status).toBe(200);
  });

  test.each([
    ['a missing password', { email: 'ada@example.com' }],
    ['a password that is not text', { email: 'ada@example.com', password: 12345678 }],
    ['a NUL character in the email', { email: 'a\u0000@example.com', password }],
    ['an email over 254 characters', { email: `${'x'.repeat(250)}@x.se`, password }],
  ])('refuses %s with 400', async (_, body) => {
    expect((await request('POST', '/api/login', body)).status).toBe(400);
  });
});
