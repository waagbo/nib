import { expect, test } from 'vitest';
import { buildApp } from '../../src/server/app.js';
import { client, signedUp, startTestApp } from '../support/app.js';

test('a second start on the same database keeps what is there', async () => {
  const first = await startTestApp();
  try {
    const ada = await signedUp(first);
    await ada.request('POST', '/api/boards', { name: 'Kept' });

    const second = { ...first, app: await buildApp({ databaseUrl: first.databaseUrl }) };
    try {
      const again = client(second);
      again.cookie = ada.cookie;
      const boards = await again.request('GET', '/api/boards');
      expect(boards.body).toMatchObject([{ name: 'Kept' }]);
    } finally {
      await second.app.close();
    }
  } finally {
    await first.close();
  }
});
