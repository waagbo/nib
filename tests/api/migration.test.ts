import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { buildApp } from '../../src/server/app.js';
import { connect, migrate } from '../../src/server/db.js';
import { createTestSchema } from '../database.js';

test('a session from before sessions expired still works, and counts as just used', async () => {
  const schema = await createTestSchema();
  const sql = connect(schema.url);
  try {
    // The database as the first version of the server left it.
    const first = new URL('../../src/server/migrations/001_initial.sql', import.meta.url);
    await sql.unsafe(await readFile(first, 'utf8'));
    await sql`create table schema_migrations (name text primary key)`;
    await sql`insert into schema_migrations (name) values ('001_initial.sql')`;
    const [user] = await sql`
      insert into users (name, email, password_hash) values ('Ada', 'ada@example.com', 'x') returning id`;
    const idHash = createHash('sha256').update('old-session').digest();
    await sql`insert into sessions (id_hash, user_id) values (${idHash}, ${user!.id})`;

    await migrate(sql);

    let time = Date.now() + 29 * 24 * 60 * 60 * 1000;
    const app = await buildApp({ sql, now: () => new Date(time) });
    const me = () => app.inject({ url: '/api/me', headers: { cookie: 'session=old-session' } });
    expect((await me()).statusCode).toBe(200);
    time += 30 * 24 * 60 * 60 * 1000;
    expect((await me()).statusCode).toBe(401);
    await app.close();
  } finally {
    await sql.end();
    await schema.drop();
  }
});
