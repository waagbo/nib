import { expect, test } from 'vitest';
import { useApp } from './harness.js';

const { request } = useApp({ secureCookies: true });

test('the session cookie is Secure in production', async () => {
  const response = await request('POST', '/api/signup', { name: 'Ada', email: 'ada@example.com', password: 'correct horse' });

  expect(response.cookies[0]).toMatchObject({ secure: true, httpOnly: true });
});
