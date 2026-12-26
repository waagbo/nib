import { expect, test } from 'vitest';
import { useApp } from './harness.js';

const { request } = useApp({ secureCookies: true });

test('the session cookie is Secure in production, whenever it is set or cleared', async () => {
  const account = { email: 'ada@example.com', password: 'correct horse' };
  const signedUp = await request('POST', '/api/signup', { name: 'Ada', ...account });
  const loggedIn = await request('POST', '/api/login', account);
  const cookie = `session=${loggedIn.cookies[0]!.value}`;
  const renewed = await request('GET', '/api/me', undefined, cookie);
  const cleared = await request('POST', '/api/logout', undefined, cookie);

  for (const response of [signedUp, loggedIn, renewed, cleared]) {
    expect(response.cookies).toEqual([expect.objectContaining({ name: 'session', secure: true, httpOnly: true })]);
  }
});
