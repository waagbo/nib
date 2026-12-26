// The built server as `npm start` runs it: what it reads from the environment.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createTestSchema } from '../database.js';

let schema: Awaited<ReturnType<typeof createTestSchema>>;
test.beforeAll(async () => {
  schema = await createTestSchema();
});
test.afterAll(async () => {
  await schema.drop();
});

/** Runs the server with only the given settings, over an otherwise ordinary environment. */
function start(settings: Record<string, string>, main = 'dist/server/main.js') {
  const env = { ...process.env };
  delete env.DATABASE_URL;
  delete env.PORT;
  delete env.NODE_ENV;
  delete env.TRUST_PROXY;
  delete env.SIGNUP_LIMIT;
  delete env.SIGNUP_WINDOW_SECONDS;
  delete env.LOGIN_LIMIT;
  delete env.LOGIN_WINDOW_SECONDS;
  const server = spawn(process.execPath, [main], { env: { ...env, ...settings } });
  let output = '';
  server.stdout.on('data', (chunk) => (output += chunk));
  server.stderr.on('data', (chunk) => (output += chunk));
  const exited = once(server, 'exit');
  return {
    server,
    exited,
    output: () => output,
    listening: () => expect.poll(() => output, { timeout: 10_000 }).toContain('listening'),
    async stop() {
      server.kill('SIGTERM');
      await exited;
    },
  };
}

test('exits with an explanation when DATABASE_URL is not set', async () => {
  const app = start({});

  const [code] = await app.exited;

  expect(code).toBe(1);
  expect(app.output()).toContain('DATABASE_URL is not set');
});

// Needs port 3000 to be free.
test('listens on port 3000 when PORT is not set', async ({ request }) => {
  const app = start({ DATABASE_URL: schema.url });
  try {
    await app.listening();

    expect(app.output()).toContain('http://localhost:3000');
    expect((await request.get('http://localhost:3000/api/boards')).status()).toBe(401);
  } finally {
    await app.stop();
  }
});

for (const [mode, secure] of [['production', true], ['development', false]] as const) {
  test(`in ${mode} the session cookie is ${secure ? '' : 'not '}Secure`, async ({ request }) => {
    const app = start({ DATABASE_URL: schema.url, PORT: '3101', NODE_ENV: mode });
    try {
      await app.listening();

      const response = await request.post('http://localhost:3101/api/signup', {
        data: { name: 'Ada', email: `${mode}@example.com`, password: 'correct horse' },
      });

      expect(response.status()).toBe(201);
      expect(response.headers()['set-cookie']?.includes('; Secure')).toBe(secure);
    } finally {
      await app.stop();
    }
  });
}

test('takes the rate limits and the trusted proxy from the environment', async ({ request }) => {
  const app = start({
    DATABASE_URL: schema.url,
    PORT: '3101',
    TRUST_PROXY: 'loopback',
    SIGNUP_LIMIT: '1',
    SIGNUP_WINDOW_SECONDS: '600',
    LOGIN_LIMIT: '2',
    LOGIN_WINDOW_SECONDS: '600',
  });
  try {
    await app.listening();
    // 127.0.0.1, not localhost, so that the server surely sees a loopback address it listens on.
    const post = async (path: string, email: string, from: string) => {
      const response = await request.post(`http://127.0.0.1:3101/api/${path}`, {
        data: { name: 'Ada', email, password: 'wrong horse' },
        headers: { 'x-forwarded-for': from },
      });
      return response.status();
    };

    expect(await post('signup', 'first@example.com', '198.51.100.1')).toBe(201);
    expect(await post('signup', 'second@example.com', '198.51.100.1')).toBe(429);
    expect(await post('signup', 'second@example.com', '198.51.100.2')).toBe(201);
    const logins = [];
    for (let i = 0; i < 3; i++) logins.push(await post('login', 'nobody@example.com', '198.51.100.1'));
    expect(logins).toEqual([401, 401, 429]);
  } finally {
    await app.stop();
  }
});

for (const [name, value] of [
  ['LOGIN_LIMIT', 'ten'],
  ['SIGNUP_WINDOW_SECONDS', '0'],
  ['TRUST_PROXY', 'true'],
] as const) {
  test(`exits with an explanation when ${name} is ${value}`, async () => {
    const app = start({ DATABASE_URL: schema.url, PORT: '3101', [name]: value });

    try {
      await expect.poll(() => app.server.exitCode, { timeout: 10_000 }).toBe(1);
      expect(app.output()).toContain(name);
    } finally {
      await app.stop();
    }
  });
}

test('takes limit settings of up to nine digits', async ({ request }) => {
  const app = start({
    DATABASE_URL: schema.url,
    PORT: '3101',
    LOGIN_LIMIT: '999999999',
    LOGIN_WINDOW_SECONDS: '999999999',
    SIGNUP_LIMIT: '999999999',
    SIGNUP_WINDOW_SECONDS: '999999999',
  });
  try {
    await app.listening();

    const data = { name: 'Ada', email: 'nine@example.com', password: 'correct horse' };
    expect((await request.post('http://localhost:3101/api/signup', { data })).status()).toBe(201);
    expect((await request.post('http://localhost:3101/api/login', { data })).status()).toBe(200);
  } finally {
    await app.stop();
  }
});

for (const name of ['LOGIN_LIMIT', 'LOGIN_WINDOW_SECONDS', 'SIGNUP_LIMIT', 'SIGNUP_WINDOW_SECONDS']) {
  test(`refuses ${name} of ten digits`, async () => {
    const app = start({ DATABASE_URL: schema.url, PORT: '3101', [name]: '1000000000' });
    try {
      await expect.poll(() => app.server.exitCode, { timeout: 10_000 }).toBe(1);
      expect(app.output()).toContain(name);
    } finally {
      await app.stop();
    }
  });
}

test('does not blame TRUST_PROXY for another failure to start', async () => {
  // A copy of the built server whose web app is a file, not a directory.
  const copy = 'dist/broken';
  mkdirSync(copy, { recursive: true });
  cpSync('dist/server', `${copy}/server`, { recursive: true });
  cpSync('dist/shared', `${copy}/shared`, { recursive: true });
  writeFileSync(`${copy}/web`, '');
  const app = start({ DATABASE_URL: schema.url, PORT: '3101', TRUST_PROXY: 'loopback' }, `${copy}/server/main.js`);
  try {
    await expect.poll(() => app.server.exitCode, { timeout: 10_000 }).toBe(1);

    expect(app.output()).toContain('ENOTDIR');
    expect(app.output()).not.toContain('TRUST_PROXY');
  } finally {
    await app.stop();
    rmSync(copy, { recursive: true });
  }
});
