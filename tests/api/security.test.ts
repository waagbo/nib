import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { client, signedUp, startTestApp, type TestApp } from '../support/app.js';

const minute = 60 * 1000;
const day = 24 * 60 * minute;

let clock = Date.parse('2027-01-01T12:00:00Z');
let testApp: TestApp;
beforeAll(async () => {
  testApp = await startTestApp({ now: () => clock });
  await signedUp(testApp, 'ada@example.com');
});
afterAll(() => testApp.close());

const password = 'correct horse';
const signup = (body: object) => client(testApp).request('POST', '/api/signup', body);
const login = (email: string, secret: string, ip = '10.0.0.1') =>
  client(testApp, { ip }).request('POST', '/api/login', { email, password: secret });

test('sign-up refuses bad input with 400 and an error', async () => {
  const good = { name: 'Bo', email: 'bo@example.com', password };
  for (const body of [
    { ...good, password: 'seven77' },
    { ...good, name: '  ' },
    { ...good, name: 7 },
    { ...good, email: 'not-an-email' },
    { ...good, admin: true },
    { name: 'Bo', email: 'bo@example.com' },
  ]) {
    const answer = await signup(body);
    expect(answer.status, JSON.stringify(body)).toBe(400);
    expect(answer.body).toEqual({ error: expect.any(String) });
  }
  expect((await signup({ ...good, password: 'eight888' })).status).toBe(201);
});

test('an email already signed up, in any case, gets 409', async () => {
  const answer = await signup({ name: 'Eve', email: 'ADA@example.com', password });
  expect(answer.status).toBe(409);
  expect(answer.body).toEqual({ error: 'that email is already signed up' });
});

test('only JSON bodies are accepted', async () => {
  const body = JSON.stringify({ email: 'ada@example.com', password });
  for (const contentType of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
    const answer = await testApp.app.inject({
      method: 'POST',
      url: '/api/login',
      headers: { 'content-type': contentType },
      payload: body,
    });
    expect(answer.statusCode, contentType).toBe(415);
    expect(answer.json()).toEqual({ error: expect.any(String) });
  }
});

test('an unknown API address gets 404 as JSON', async () => {
  const answer = await client(testApp).request('GET', '/api/nothing');
  expect(answer.status).toBe(404);
  expect(answer.body).toEqual({ error: 'not found' });
});

test('the cookie is HttpOnly and SameSite=Lax, lasts 30 days, and is Secure only over HTTPS', async () => {
  const plain = await login('ada@example.com', password);
  const cookie = plain.response.cookies.find((c) => c.name === 'session')!;
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 30 * 24 * 60 * 60 });
  expect(cookie.secure).toBeFalsy();

  // The server itself speaks HTTP, so HTTPS means a proxy in front of it that says so.
  const overHttps = await testApp.app.inject({
    method: 'POST',
    url: '/api/login',
    headers: { 'x-forwarded-proto': 'https' },
    payload: { email: 'ada@example.com', password },
  });
  expect(overHttps.cookies.find((c) => c.name === 'session')).toMatchObject({ secure: true, httpOnly: true });
});

test('a session lasts 30 days from its last use', async () => {
  const ada = client(testApp);
  await ada.request('POST', '/api/login', { email: 'ada@example.com', password });
  clock += 29 * day;
  expect((await ada.request('GET', '/api/me')).status).toBe(200);
  clock += 29 * day;
  expect((await ada.request('GET', '/api/me')).status).toBe(200);
  clock += 30 * day + minute;
  expect((await ada.request('GET', '/api/me')).status).toBe(401);
});

test('passwords are stored as scrypt hashes and session IDs only hashed', async () => {
  const ada = client(testApp);
  await ada.request('POST', '/api/login', { email: 'ada@example.com', password });
  const sessionId = ada.cookie!.split('=')[1]!;

  // Looked up in the database, because the point is what the API never shows.
  const database = new pg.Client({ connectionString: testApp.databaseUrl });
  await database.connect();
  const stored = await database.query("select password_hash from users where email = 'ada@example.com'");
  const sessions = await database.query('select * from sessions');
  await database.end();

  expect(stored.rows[0].password_hash).toMatch(/^scrypt\$131072\$8\$1\$/);
  expect(stored.rows[0].password_hash).not.toContain(password);
  expect(JSON.stringify(sessions.rows)).not.toContain(sessionId);
});

test('10 failed logins in 15 minutes block that email and address, and only that pair', async () => {
  await signedUp(testApp, 'cy@example.com', 'Cy');
  for (let i = 0; i < 10; i++) {
    expect((await login(i % 2 ? 'CY@example.com' : 'cy@example.com', 'wrong horse')).status).toBe(401);
  }
  const blocked = await login('cy@example.com', password);
  expect(blocked.status).toBe(429);
  expect(blocked.body).toEqual({ error: expect.any(String) });

  expect((await login('cy@example.com', password, '10.0.0.2')).status).toBe(200);
  expect((await login('ada@example.com', password)).status).toBe(200);

  clock += 14 * minute;
  expect((await login('cy@example.com', password)).status).toBe(429);
  clock += 1 * minute;
  expect((await login('cy@example.com', password)).status).toBe(200);
});

test('failed logins sent all at once are limited too', async () => {
  const answers = await Promise.all(Array.from({ length: 14 }, () => login('dee@example.com', 'wrong horse')));
  expect(answers.map((a) => a.status).sort()).toEqual([...Array(10).fill(401), ...Array(4).fill(429)]);
});

// JavaScript and PostgreSQL lower-case some letters differently, İ among them.
test('spellings of an email that find the same account share its failed logins', async () => {
  await signedUp(testApp, 'iris@example.com', 'Iris');
  for (let i = 0; i < 10; i++) {
    expect((await login('iris@example.com', 'wrong horse')).status).toBe(401);
  }
  for (const spelling of ['İris@example.com', 'irİs@example.com', 'IRIS@example.com']) {
    expect((await login(spelling, password)).status, spelling).toBe(429);
  }
});
