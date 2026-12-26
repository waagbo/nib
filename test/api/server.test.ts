import pg from 'pg';
import { describe, expect, test } from 'vitest';
import { buildApp } from '../../src/server/app.ts';
import { testDatabaseUrl } from '../database.ts';
import { useApp } from './helpers.ts';

const { signedUp } = useApp();

describe('the database', () => {
  // A query is the only way to see what the server stores.
  test('contains no password and no session identifier, and each hash has its own salt', async () => {
    const first = await signedUp();
    const second = await signedUp();
    const client = new pg.Client({ connectionString: testDatabaseUrl() });
    await client.connect();
    const users = await client.query('SELECT password_hash FROM users WHERE id = ANY($1)', [[first.user.id, second.user.id]]);
    const sessions = await client.query('SELECT * FROM sessions');
    await client.end();

    const [a, b] = users.rows.map((row) => row.password_hash);
    expect(a).not.toBe(b);
    expect(a + b).not.toContain('correct horse');
    expect(JSON.stringify(sessions.rows)).not.toContain(first.cookie.split('=')[1]);
  });

  test('keeps its data when the server starts again', async () => {
    const ada = await signedUp();
    const again = await buildApp({ databaseUrl: testDatabaseUrl() });
    const me = await again.inject({ url: '/api/me', headers: { cookie: ada.cookie } });
    await again.close();
    expect(me.json()).toEqual(ada.user);
  });
});
