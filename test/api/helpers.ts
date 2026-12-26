import { afterAll, beforeAll } from 'vitest';
import { buildApp } from '../../src/server/app.ts';
import { testDatabaseUrl } from '../database.ts';

type App = Awaited<ReturnType<typeof buildApp>>;

export function useApp() {
  let app: App;
  const clock = { now: new Date('2027-01-01T12:00:00Z') };
  beforeAll(async () => {
    app = await buildApp({ databaseUrl: testDatabaseUrl(), now: () => clock.now });
    // A simulated request has no TLS socket. This gives it one.
    app.addHook('onRequest', async (request) => {
      if (request.headers['x-test-tls']) Object.assign(request.raw.socket, { encrypted: true });
    });
  });
  afterAll(() => app.close());

  /** A browser with its own cookie. */
  function client(options: { address?: string; https?: boolean } = {}) {
    let cookie = '';
    async function request(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, body?: object) {
      const response = await app.inject({
        method,
        url,
        payload: body,
        headers: { cookie, ...(options.https ? { 'x-test-tls': '1' } : {}) },
        remoteAddress: options.address ?? '127.0.0.1',
      });
      const setCookie = response.headers['set-cookie'];
      if (setCookie) cookie = String(setCookie).split(';')[0];
      return {
        status: response.statusCode,
        body: response.body && response.json(),
        setCookie: String(setCookie ?? ''),
      };
    }
    return {
      request,
      get cookie() { return cookie; },
      set cookie(value: string) { cookie = value; },
    };
  }

  let users = 0;
  async function signedUp(name = 'Ada') {
    const c = client();
    const email = `user${++users}-${Math.random().toString(36).slice(2)}@example.com`;
    const { body } = await c.request('POST', '/api/signup', { name, email, password: 'correct horse' });
    return Object.assign(c, { user: body as { id: number; name: string; email: string } });
  }

  return { client, signedUp, clock };
}
