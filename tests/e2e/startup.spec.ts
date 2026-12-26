// The built server as `npm start` runs it: what it reads from the environment.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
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
function start(settings: Record<string, string>) {
  const env = { ...process.env };
  delete env.DATABASE_URL;
  delete env.PORT;
  delete env.NODE_ENV;
  const server = spawn(process.execPath, ['dist/server/main.js'], { env: { ...env, ...settings } });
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
