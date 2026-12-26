import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/server/app.js';
import { useServer } from './harness.js';

const server = useServer();

describe('server start', () => {
  it('prepares the tables one time, and keeps the data at the next start', async () => {
    const ada = await server.signedUp();
    await ada.request('POST', '/api/boards', { name: 'Launch' });

    const [second, third] = await Promise.all([
      buildApp({ databaseUrl: server.databaseUrl }),
      buildApp({ databaseUrl: server.databaseUrl }),
    ]);
    const boards = (await ada.request('GET', '/api/boards')).body;
    await second.close();
    await third.close();

    expect(boards).toEqual([expect.objectContaining({ name: 'Launch' })]);
  });
});
