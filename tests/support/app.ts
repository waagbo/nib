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
