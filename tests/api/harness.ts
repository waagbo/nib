import { afterAll, beforeAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/server/app.js';
import { connect, migrate, type Sql } from '../../src/server/db.js';
import { createTestSchema } from '../database.js';

/** Runs the server against its own schema for the duration of a test file. */
export function useApp(options: { secureCookies?: boolean; webRoot?: string } = {}) {
  let app: FastifyInstance;
  let sql: Sql;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const schema = await createTestSchema();
    drop = schema.drop;
    sql = connect(schema.url);
    await migrate(sql);
    app = await buildApp({ sql, ...options });
  });

  afterAll(async () => {
    await app?.close();
    await sql?.end();
    await drop?.();
  });

  type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
  async function request(method: Method, url: string, body?: unknown, cookie?: string) {
    const response = await app.inject({
      method,
      url,
      headers: cookie ? { cookie } : {},
      ...(body === undefined ? {} : { payload: body as object }),
    });
    return {
      status: response.statusCode,
      body: response.body ? response.json() : undefined,
      cookies: response.cookies,
    };
  }

  let users = 0;
  /** Signs up a new user and returns a client that sends their session cookie. */
  async function signUp(name = 'Ada') {
    const email = `user${++users}@example.com`;
    const response = await request('POST', '/api/signup', { name, email, password: 'correct horse' });
    const [session] = response.cookies;
    if (response.status !== 201 || !session) throw new Error(`sign-up failed: ${response.status}`);
    const cookie = `${session.name}=${session.value}`;
    return {
      user: response.body as { id: number; name: string; email: string },
      cookie,
      get: (url: string) => request('GET', url, undefined, cookie),
      post: (url: string, body?: unknown) => request('POST', url, body, cookie),
    };
  }

  /** Sends a body exactly as written, for what `request` cannot express. */
  async function send(url: string, contentType: string, payload: string, cookie?: string) {
    const headers = { 'content-type': contentType, ...(cookie ? { cookie } : {}) };
    const response = await app.inject({ method: 'POST', url, headers, payload });
    return { status: response.statusCode, body: response.json() };
  }

  /** For breaking the database, to see how a failure inside the server is answered. */
  const database = () => sql;

  async function page(url: string) {
    const response = await app.inject({ method: 'GET', url });
    return { status: response.statusCode, text: response.body };
  }

  return { request, send, page, signUp, database };
}
