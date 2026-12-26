import { afterAll, beforeAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp, type AppOptions } from '../../src/server/app.js';
import { connect, migrate, type Sql } from '../../src/server/db.js';
import { createTestSchema } from '../database.js';

/** Where a request comes from, and what it says about itself. */
export interface From {
  address?: string;
  headers?: Record<string, string>;
}

/** Runs the server against its own schema for the duration of a test file. */
export function useApp(options: Omit<AppOptions, 'sql'> = {}) {
  let app: FastifyInstance;
  let sql: Sql;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const schema = await createTestSchema();
    drop = schema.drop;
    sql = connect(schema.url);
    await migrate(sql);
    // Test files sign up more people from one address than the limit allows.
    app = await buildApp({ sql, rateLimits: { signup: { max: 1000, windowSeconds: 3600 } }, ...options });
  });

  afterAll(async () => {
    await app?.close();
    await sql?.end();
    await drop?.();
  });

  type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
  async function request(method: Method, url: string, body?: unknown, cookie?: string, from: From = {}) {
    const response = await app.inject({
      method,
      url,
      headers: { ...from.headers, ...(cookie ? { cookie } : {}) },
      ...(from.address ? { remoteAddress: from.address } : {}),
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
      patch: (url: string, body?: unknown) => request('PATCH', url, body, cookie),
      delete: (url: string) => request('DELETE', url, undefined, cookie),
    };
  }

  /** Sends a body exactly as written, for what `request` cannot express. */
  async function send(url: string, contentType: string, payload: string, cookie?: string, method: Method = 'POST') {
    const headers = { 'content-type': contentType, ...(cookie ? { cookie } : {}) };
    const response = await app.inject({ method, url, headers, payload });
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
