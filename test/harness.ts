import { afterAll, beforeAll } from 'vitest';
import pg from 'pg';
import { buildApp } from '../src/server/app.js';
import { createTestSchema } from './schema.js';

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export const password = 'correct horse';

/** Signs up a person with this email address and `password`, and returns the address. */
export async function register(app: Awaited<ReturnType<typeof buildApp>>, email: string) {
  const payload = { name: 'Ada', email, password };
  const response = await app.inject({ method: 'POST', url: '/api/signup', payload });
  if (response.statusCode !== 201) throw new Error(`sign-up failed: ${response.statusCode}`);
  return email;
}

/** A server on its own database schema, for the tests of one file. */
export function useServer() {
  let schema: Awaited<ReturnType<typeof createTestSchema>>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let db: pg.Pool;
  /** The time that the server sees. Without it, the server sees the real time. */
  let time: number | undefined;

  beforeAll(async () => {
    schema = await createTestSchema();
    app = await buildApp({ databaseUrl: schema.url, now: () => new Date(time ?? Date.now()) });
    db = new pg.Pool({ connectionString: schema.url });
  });

  afterAll(async () => {
    await db?.end();
    await app?.close();
    await schema?.drop();
  });

  /** A client that keeps its cookie, as one browser does. */
  function client() {
    let cookie = '';
    async function request(method: Method, url: string, body?: object) {
      const response = await app.inject({
        method,
        url,
        headers: cookie ? { cookie } : {},
        ...(body === undefined ? {} : { payload: body }),
      });
      const setCookie = response.cookies[0];
      if (setCookie) cookie = `${setCookie.name}=${setCookie.value}`;
      return {
        status: response.statusCode,
        body: response.body ? response.json() : undefined,
        cookies: response.cookies,
      };
    }
    return { request };
  }

  let users = 0;

  /** A new client that has signed up. */
  async function signedUp(name = 'Ada') {
    const c = client();
    const email = `${name.toLowerCase()}-${++users}@example.com`;
    const response = await c.request('POST', '/api/signup', { name, email, password });
    if (response.status !== 201) throw new Error(`sign-up failed: ${response.status}`);
    return { ...c, user: response.body as { id: number; name: string; email: string } };
  }

  return {
    client,
    signedUp,
    /** Stops the clock of the server at this time, in milliseconds. */
    setTime(milliseconds: number) {
      time = milliseconds;
    },
    get app() {
      return app;
    },
    get db() {
      return db;
    },
    get databaseUrl() {
      return schema.url;
    },
  };
}
