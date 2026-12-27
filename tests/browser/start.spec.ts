import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createTestDatabase } from '../database.js';
import { expect, runServer, test } from './fixtures.js';

/** Runs the built server with exactly these settings added, and collects what it says. */
function start(settings: Record<string, string>) {
  const env = { ...process.env, ...settings };
  for (const name of ['PORT', 'DATABASE_URL']) if (!(name in settings)) delete env[name];
  const child = spawn(process.execPath, ['dist/server/main.js'], { env });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  return { child, output: () => output };
}

test('without PORT the server takes port 3000', async () => {
  const db = await createTestDatabase();
  const server = start({ DATABASE_URL: db.url });
  try {
    // Whether 3000 is free or someone else has it, the output names the port that was tried.
    await expect.poll(server.output).toMatch(/listening on http:\/\/127\.0\.0\.1:3000\b|EADDRINUSE[^\n]*:3000\b/);
  } finally {
    if (server.child.exitCode === null) {
      const exited = once(server.child, 'exit');
      server.child.kill('SIGTERM');
      await exited;
    }
    await db.drop();
  }
});

test('without DATABASE_URL the server says so and stops', async () => {
  const server = start({ PORT: '0' });
  const [code] = await once(server.child, 'close');
  expect(code).toBe(1);
  expect(server.output()).toContain('DATABASE_URL is not set.');
});

/** A wrong login for one email, from the address a proxy would name. */
const wrongLogin = async (url: string, forwardedFor = '203.0.113.1') =>
  (
    await fetch(`${url}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': forwardedFor },
      body: JSON.stringify({ email: 'ada@example.com', password: 'wrong horse' }),
    })
  ).status;

test('LOGIN_FAILURE_LIMIT changes the number, and the count survives a restart', async () => {
  const db = await createTestDatabase();
  let server = await runServer(db.url, { LOGIN_FAILURE_LIMIT: '2' });
  try {
    expect(await wrongLogin(server.url)).toBe(401);
    await server.stop();
    server = await runServer(db.url, { LOGIN_FAILURE_LIMIT: '2' });
    expect(await wrongLogin(server.url)).toBe(401);
    expect(await wrongLogin(server.url)).toBe(429);
    // Without TRUST_PROXY, another claimed address makes no difference.
    expect(await wrongLogin(server.url, '203.0.113.2')).toBe(429);
  } finally {
    await server.stop();
    await db.drop();
  }
});

test('with TRUST_PROXY=true the address comes from the proxy', async () => {
  const db = await createTestDatabase();
  const server = await runServer(db.url, { LOGIN_FAILURE_LIMIT: '1', TRUST_PROXY: 'true' });
  try {
    expect(await wrongLogin(server.url)).toBe(401);
    expect(await wrongLogin(server.url)).toBe(429);
    expect(await wrongLogin(server.url, '203.0.113.2')).toBe(401);
  } finally {
    await server.stop();
    await db.drop();
  }
});

for (const [name, value] of [
  ['LOGIN_FAILURE_LIMIT', '0'],
  ['LOGIN_FAILURE_LIMIT', 'ten'],
  ['TRUST_PROXY', 'yes please'],
] as const) {
  test(`with ${name}=${value} the server says so and stops`, async () => {
    const server = start({ PORT: '0', DATABASE_URL: 'postgres://nobody@127.0.0.1:1/none', [name]: value });
    const [code] = await once(server.child, 'close');
    expect(code).toBe(1);
    expect(server.output()).toContain(`${name} must be`);
  });
}

for (const [value, trusted] of [
  ['1', true],
  ['0', false],
  ['false', false],
] as const) {
  test(`with TRUST_PROXY=${value} the proxy is ${trusted ? '' : 'not '}believed`, async () => {
    const db = await createTestDatabase();
    const server = await runServer(db.url, { LOGIN_FAILURE_LIMIT: '1', TRUST_PROXY: value });
    try {
      expect(await wrongLogin(server.url)).toBe(401);
      expect(await wrongLogin(server.url, '203.0.113.2')).toBe(trusted ? 401 : 429);
    } finally {
      await server.stop();
      await db.drop();
    }
  });
}
