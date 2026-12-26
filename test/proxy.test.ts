import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/server/app.js';
import { password, register } from './harness.js';
import { createTestSchema } from './schema.js';

/*
 * A server behind an HTTPS proxy at 10.0.0.1. The proxy gives the address of the
 * client in X-Forwarded-For, and the protocol in X-Forwarded-Proto.
 */

const proxy = '10.0.0.1';

let schema: Awaited<ReturnType<typeof createTestSchema>>;
type App = Awaited<ReturnType<typeof buildApp>>;
let trusting: App;
let direct: App;

beforeAll(async () => {
  schema = await createTestSchema();
  trusting = await buildApp({ databaseUrl: schema.url, trustProxy: proxy });
  direct = await buildApp({ databaseUrl: schema.url });
});

afterAll(async () => {
  await trusting?.close();
  await direct?.close();
  await schema?.drop();
});

interface Via {
  peer?: string;
  forwardedFor?: string;
  proto?: string;
}

function post(app: App, url: string, body: object | undefined, via: Via, cookie?: string) {
  const { peer = proxy, forwardedFor, proto } = via;
  return app.inject({
    method: 'POST',
    url,
    remoteAddress: peer,
    headers: {
      ...(forwardedFor && { 'x-forwarded-for': forwardedFor }),
      ...(proto && { 'x-forwarded-proto': proto }),
      ...(cookie && { cookie }),
    },
    ...(body && { payload: body }),
  });
}

/** Makes 10 failed logins, and then tries the correct password from `next`. */
async function statusAfterFailures(app: App, email: string, failing: Via, next: Via) {
  for (let i = 0; i < 10; i++) await post(app, '/api/login', { email, password: 'wrong horse' }, failing);
  return (await post(app, '/api/login', { email, password }, next)).statusCode;
}

describe('with TRUST_PROXY', () => {
  it('limits each client address that the proxy gives', async () => {
    const email = await register(direct, 'clients@example.com');
    const first = { forwardedFor: '203.0.113.1' };

    expect(await statusAfterFailures(trusting, email, first, first)).toBe(429);
    const second = await post(trusting, '/api/login', { email, password }, { forwardedFor: '203.0.113.2' });
    expect(second.statusCode).toBe(200);
  });

  it('does not use an address that the client put before the one from the proxy', async () => {
    const email = await register(direct, 'spoof@example.com');

    const status = await statusAfterFailures(
      trusting,
      email,
      { forwardedFor: '203.0.113.1' },
      { forwardedFor: '198.51.100.7, 203.0.113.1' },
    );

    expect(status).toBe(429);
  });

  it('ignores the headers of a request that does not come from the proxy', async () => {
    const email = await register(direct, 'around@example.com');
    const peer = '192.0.2.9';

    const status = await statusAfterFailures(
      trusting,
      email,
      { peer, forwardedFor: '203.0.113.1' },
      { peer, forwardedFor: '203.0.113.2', proto: 'https' },
    );

    expect(status).toBe(429);
  });

  it('sets a Secure cookie over HTTPS, at sign-up, login, use and logout', async () => {
    const via = { proto: 'https' };
    const email = 'https@example.com';

    const signup = await post(trusting, '/api/signup', { name: 'Ada', email, password }, via);
    const login = await post(trusting, '/api/login', { email, password }, via);
    const cookie = `session=${login.cookies[0]!.value}`;
    const me = await trusting.inject({
      url: '/api/me',
      remoteAddress: proxy,
      headers: { cookie, 'x-forwarded-proto': 'https' },
    });
    const logout = await post(trusting, '/api/logout', undefined, via, cookie);

    for (const response of [signup, login, me, logout]) {
      expect(response.cookies[0]).toMatchObject({ secure: true, httpOnly: true, sameSite: 'Lax' });
    }
  });

  it('sets no Secure cookie over HTTP', async () => {
    const email = await register(direct, 'http@example.com');

    const login = await post(trusting, '/api/login', { email, password }, { proto: 'http' });

    expect(login.cookies[0]).not.toHaveProperty('secure');
  });

  it('sets no Secure cookie when a different computer says that it used HTTPS', async () => {
    const email = await register(direct, 'untrusted@example.com');

    const via = { peer: '192.0.2.9', proto: 'https' };
    const login = await post(trusting, '/api/login', { email, password }, via);

    expect(login.statusCode).toBe(200);
    expect(login.cookies[0]).not.toHaveProperty('secure');
  });

  it.each([
    ['IPv4', 'ipv4-port@example.com', '203.0.113.50', '203.0.113.50:1111', '203.0.113.50:2222'],
    ['IPv6 in brackets', 'ipv6-port@example.com', '2001:db8::1', '[2001:db8::1]:1111', '[2001:db8::1]:2222'],
  ])('counts an %s address without its port', async (_label, email, bare, first, second) => {
    await register(direct, email);

    const status = await statusAfterFailures(trusting, email, { forwardedFor: first }, { forwardedFor: second });
    const withoutPort = await post(trusting, '/api/login', { email, password }, { forwardedFor: bare });

    expect(status).toBe(429);
    expect(withoutPort.statusCode).toBe(429);
  });
});

describe('the value of TRUST_PROXY', () => {
  it.each([
    'true',
    '1',
    '2',
    '0',
    '10.1',
    '0x0a000001',
    '10.0.0.0/0',
    '10.0.0.0/33',
    '10.0.0.0/255.0.0.0',
    '10.0.0.1,1',
    'loopback,',
    'localhost',
    ' ',
  ])('stops the start of the server: "%s"', async (trustProxy) => {
    await expect(buildApp({ databaseUrl: schema.url, trustProxy })).rejects.toThrow(
      /^TRUST_PROXY: ".*" is not an IP address, a CIDR range, loopback, linklocal or uniquelocal$/,
    );
  });

  it.each(['10.0.0.1', '2001:db8::1', '10.0.0.0/8', 'fd00::/8', 'loopback, 10.0.0.0/8,192.0.2.1', 'linklocal,uniquelocal'])(
    'can be "%s"',
    async (trustProxy) => {
      const app = await buildApp({ databaseUrl: schema.url, trustProxy });
      await app.close();
    },
  );

  it('trusts each address in a list and in a range', async () => {
    const app = await buildApp({ databaseUrl: schema.url, trustProxy: 'loopback, 10.0.0.0/8' });
    const email = await register(direct, 'list@example.com');

    for (const peer of ['127.0.0.1', '10.200.3.4']) {
      const login = await post(app, '/api/login', { email, password }, { peer, proto: 'https' });
      expect(login.cookies[0], peer).toMatchObject({ secure: true });
    }
    await app.close();
  });
});

describe('without TRUST_PROXY', () => {
  it('uses the address of the connection, and ignores the headers', async () => {
    const email = await register(direct, 'direct@example.com');

    const status = await statusAfterFailures(
      direct,
      email,
      { forwardedFor: '203.0.113.1' },
      { forwardedFor: '203.0.113.2' },
    );
    const other = await post(direct, '/api/login', { email, password }, { peer: '10.0.0.2', proto: 'https' });

    expect(status).toBe(429);
    expect(other.statusCode).toBe(200);
    expect(other.cookies[0]).not.toHaveProperty('secure');
  });
});
