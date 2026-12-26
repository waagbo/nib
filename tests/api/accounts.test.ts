import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { query, testDatabaseUrl } from '../database.js';
import { newEmail, signedUp, startApp, visitor } from './helpers.js';

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

describe('sign up, log in, log out', () => {
  it('signs a user up and logs them in', async () => {
    const ada = visitor(app.url);
    const email = newEmail();
    const signup = await ada.send('POST', '/api/signup', { name: 'Ada', email, password: '12345678' });
    expect(signup.status).toBe(201);
    expect(signup.body).toEqual({ id: expect.any(Number), name: 'Ada', email });
    expect(signup.setCookie).toMatch(/HttpOnly/i);
    expect(signup.setCookie).toMatch(/SameSite=Lax/i);
    expect(signup.setCookie).toMatch(/Max-Age=2592000/);
    expect(signup.setCookie).not.toMatch(/Secure/i);
    expect(await ada.send('GET', '/api/me')).toMatchObject({ status: 200, body: signup.body });
  });

  it('refuses a taken email in any letter case', async () => {
    const ada = await signedUp(app.url);
    const answer = await visitor(app.url).send('POST', '/api/signup', {
      name: 'Imposter',
      email: ada.email.toUpperCase(),
      password: 'correct horse',
    });
    expect(answer).toMatchObject({ status: 409, body: { error: expect.any(String) } });
  });

  it('logs in with the email in any letter case', async () => {
    const ada = await signedUp(app.url);
    const again = visitor(app.url);
    const answer = await again.send('POST', '/api/login', { email: ada.email.toUpperCase(), password: 'correct horse' });
    expect(answer).toMatchObject({ status: 200, body: { id: ada.id, email: ada.email } });
    expect((await again.send('GET', '/api/me')).status).toBe(200);
  });

  it('answers a wrong email and a wrong password the same way', async () => {
    const ada = await signedUp(app.url);
    const wrongPassword = await visitor(app.url).send('POST', '/api/login', { email: ada.email, password: 'wrong one' });
    const wrongEmail = await visitor(app.url).send('POST', '/api/login', { email: newEmail(), password: 'wrong one' });
    expect(wrongPassword.status).toBe(401);
    expect(wrongEmail.status).toBe(401);
    expect(wrongEmail.body).toEqual(wrongPassword.body);
    expect(wrongPassword.setCookie).toBeNull();
  });

  it('ends the session on the server at log out', async () => {
    const ada = await signedUp(app.url);
    const stolen = ada.cookie;
    expect((await ada.send('POST', '/api/logout')).status).toBe(204);
    const replay = visitor(app.url);
    replay.cookie = stolen;
    expect((await replay.send('GET', '/api/me')).status).toBe(401);
  });

  it('refuses an expired session', async () => {
    const ada = await signedUp(app.url);
    // Nothing in the API moves the clock, so the test ages the session in the database.
    await ageSession(ada.id, '30 days 1 second');
    expect((await ada.send('GET', '/api/me')).status).toBe(401);
  });

  it('keeps a session for 30 days', async () => {
    const ada = await signedUp(app.url);
    const [session] = await query(
      testDatabaseUrl,
      'SELECT extract(epoch FROM expires_at - now())::float AS seconds FROM sessions WHERE user_id = $1',
      [ada.id],
    );
    expect(session.seconds).toBeGreaterThan(30 * 86_400 - 60);
    expect(session.seconds).toBeLessThanOrEqual(30 * 86_400);
    await ageSession(ada.id, '29 days 23 hours 59 minutes');
    expect((await ada.send('GET', '/api/me')).status).toBe(200);
  });

  it('accepts a name of 100 characters', async () => {
    const answer = await visitor(app.url).send('POST', '/api/signup', {
      name: 'a'.repeat(100),
      email: newEmail(),
      password: 'correct horse',
    });
    expect(answer.status).toBe(201);
  });

  it.each([
    [254, 201],
    [255, 400],
  ])('answers an email of %i characters with %i', async (length, status) => {
    const unique = newEmail();
    const email = 'a'.repeat(length - unique.length) + unique;
    const answer = await visitor(app.url).send('POST', '/api/signup', { name: 'Ada', email, password: 'correct horse' });
    expect(answer.status).toBe(status);
  });

  it.each([
    ['a short password', { name: 'Ada', password: '1234567' }],
    ['no name', { password: 'correct horse' }],
    ['a blank name', { name: '   ', password: 'correct horse' }],
    ['a name of 101 characters', { name: 'a'.repeat(101), password: 'correct horse' }],
    ['a name that is not text', { name: 5, password: 'correct horse' }],
    ['a name with a NUL character', { name: 'a\u0000b', password: 'correct horse' }],
    ['an email that is not an address', { name: 'Ada', email: 'ada', password: 'correct horse' }],
  ])('refuses a sign-up with %s', async (_, body) => {
    const answer = await visitor(app.url).send('POST', '/api/signup', { email: newEmail(), ...body });
    expect(answer).toMatchObject({ status: 400, body: { error: expect.any(String) } });
  });

  it('refuses a body that is not valid JSON', async () => {
    const answer = await visitor(app.url).send('POST', '/api/login', '{nope');
    expect(answer).toMatchObject({ status: 400, body: { error: expect.any(String) } });
  });
});

/** Makes the sessions of a user as if this much time had passed. */
async function ageSession(userId: number, interval: string) {
  await query(testDatabaseUrl, 'UPDATE sessions SET expires_at = expires_at - $2::interval WHERE user_id = $1', [
    userId,
    interval,
  ]);
}

describe('without a session', () => {
  it.each([
    ['GET', '/api/me'],
    ['POST', '/api/logout'],
    ['GET', '/api/boards'],
    ['POST', '/api/boards'],
    ['GET', '/api/boards/1'],
    ['POST', '/api/boards/1/members'],
    ['DELETE', '/api/boards/1/members/1'],
    ['PATCH', '/api/boards/1'],
    ['DELETE', '/api/boards/1'],
    ['POST', '/api/boards/1/lists'],
    ['PATCH', '/api/lists/1'],
    ['DELETE', '/api/lists/1'],
    ['POST', '/api/lists/1/cards'],
    ['POST', '/api/cards/1/move'],
    ['PATCH', '/api/cards/1'],
    ['DELETE', '/api/cards/1'],
    ['GET', '/api/nothing-here'],
  ])('%s %s answers 401', async (method, path) => {
    const answer = await visitor(app.url).send(method, path, method === 'POST' || method === 'PATCH' ? {} : undefined);
    expect(answer).toMatchObject({ status: 401, body: { error: expect.any(String) } });
  });
});
