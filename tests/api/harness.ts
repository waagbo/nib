import type { AddressInfo } from 'node:net';
import { startApp, type AppOptions } from '../../src/server/app.js';
import { createTestDatabase } from '../database.js';

export type Answer = { status: number; body: any; headers: Headers };

/** One visitor: keeps its cookie between requests, as a browser does. */
export class Visitor {
  cookie = '';
  constructor(private base: string) {}

  async request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
    const response = await fetch(this.base + path, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const set = response.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0]!.endsWith('=') ? '' : set.split(';')[0]!;
    const text = await response.text();
    const json = response.headers.get('content-type')?.includes('json');
    return { status: response.status, body: text && json ? JSON.parse(text) : text, headers: response.headers };
  }

  get = (path: string) => this.request('GET', path);
  post = (path: string, body?: unknown) => this.request('POST', path, body);
  patch = (path: string, body: unknown) => this.request('PATCH', path, body);
  delete = (path: string) => this.request('DELETE', path);
}

export async function startTestApp(options: Partial<AppOptions> = {}) {
  const database = options.databaseUrl ? undefined : await createTestDatabase();
  const app = await startApp({ databaseUrl: database?.url ?? options.databaseUrl!, port: 0, ...options });
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  let count = 0;
  return {
    base,
    visitor: () => new Visitor(base),
    /** A visitor who has signed up and so is logged in. */
    async signedUp(name = 'Ada') {
      const visitor = new Visitor(base);
      const email = `${name.toLowerCase()}${++count}@example.com`;
      const answer = await visitor.post('/api/signup', { name, email, password: 'correct horse' });
      if (answer.status !== 201) throw new Error(`signup failed: ${answer.status}`);
      return { visitor, user: answer.body as { id: number; name: string; email: string } };
    },
    async stop() {
      await app.stop();
      await database?.drop();
    },
  };
}
export type TestApp = Awaited<ReturnType<typeof startTestApp>>;
