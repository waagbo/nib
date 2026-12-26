import pg from 'pg';
import { expect, test } from 'vitest';
import { buildApp } from '../../src/server/app.js';
import { signedUp, startTestApp } from '../support/app.js';
import { createDatabase } from '../support/database.js';

test('an internal error answers 500 and says nothing about what went wrong', async () => {
  const testApp = await startTestApp();
  try {
    const ada = await signedUp(testApp);
    const database = new pg.Client({ connectionString: testApp.databaseUrl });
    await database.connect();
    await database.query('alter table boards rename to gone');
    await database.end();

    const answer = await ada.request('GET', '/api/boards');
    expect(answer.status).toBe(500);
    expect(answer.body).toEqual({ error: 'something went wrong' });
  } finally {
    await testApp.close();
  }
});

test('two servers can start on an empty database at once', async () => {
  const database = await createDatabase();
  try {
    const started = await Promise.allSettled([
      buildApp({ databaseUrl: database.url }),
      buildApp({ databaseUrl: database.url }),
    ]);
    for (const result of started) if (result.status === 'fulfilled') await result.value.close();
    expect(started.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled']);
  } finally {
    await database.drop();
  }
});
