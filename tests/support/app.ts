import { expect } from 'vitest';
import pg from 'pg';
import { buildApp } from '../../src/server/app.js';
import { createDatabase } from './database.js';

export async function startTestApp(options: { now?: () => number } = {}) {
  const database = await createDatabase();
  const app = await buildApp({ databaseUrl: database.url, ...options });
  return {
    app,
    databaseUrl: database.url,
    async close() {
      await app.close();
      await database.drop();
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof startTestApp>>;

/** A visitor with their own cookie jar, calling the server in-process. */
export function client(testApp: TestApp, options: { ip?: string } = {}) {
  let cookie: string | undefined;
  return {
    get cookie() {
      return cookie;
    },
    set cookie(value: string | undefined) {
      cookie = value;
    },
    async request(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, body?: object) {
      const response = await testApp.app.inject({
        method,
        url,
        headers: cookie ? { cookie } : {},
        ...(body ? { payload: body } : {}),
        ...(options.ip ? { remoteAddress: options.ip } : {}),
      });
      const session = response.cookies.find((c) => c.name === 'session');
      if (session) cookie = session.value ? `session=${session.value}` : undefined;
      const json = response.body ? JSON.parse(response.body) : undefined;
      return { status: response.statusCode, body: json, response };
    },
  };
}

export type Client = ReturnType<typeof client>;

export async function signedUp(testApp: TestApp, email = 'ada@example.com', name = 'Ada') {
  const visitor = client(testApp);
  const { status, body } = await visitor.request('POST', '/api/signup', { name, email, password: 'correct horse' });
  if (status !== 201) throw new Error(`sign-up failed: ${status} ${JSON.stringify(body)}`);
  return Object.assign(visitor, { user: body as { id: string; name: string; email: string } });
}

/** Signs up users with addresses of their own, for one test file's app. */
export function userMaker(testApp: () => TestApp) {
  let users = 0;
  return (name = 'Ada') => signedUp(testApp(), `user${++users}@example.com`, name);
}

/** Posts, expecting 201, and answers what was created. */
export async function create(by: Client, url: string, body: object) {
  const answer = await by.request('POST', url, body);
  expect(answer.status, JSON.stringify(answer.body)).toBe(201);
  return answer.body;
}

/** Goes to the database, for what the API can't do: a change held half done. */
export async function withDatabase<T>(testApp: TestApp, use: (db: pg.Client) => Promise<T>) {
  const db = new pg.Client({ connectionString: testApp.databaseUrl });
  await db.connect();
  try {
    return await use(db);
  } finally {
    await db.end();
  }
}

/** Waits until this many requests are waiting for a lock. */
export async function lockAwaited(db: pg.Client, requests = 1) {
  await expect
    .poll(async () => {
      // Within a transaction, the activity is otherwise seen as it was at the first look.
      await db.query('select pg_stat_clear_snapshot()');
      const waiting = await db.query("select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'");
      return waiting.rowCount;
    })
    .toBe(requests);
}
