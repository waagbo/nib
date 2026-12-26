import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { expect, request, test } from '@playwright/test';
import { freshDatabase } from '../database.js';
import { newEmail } from './helpers.js';

// These start servers of their own, on their own ports.
function npmStart(env: Record<string, string>) {
  const { DATABASE_URL: _, PORT: __, ...rest } = process.env;
  // A process group, so that stopping npm also stops the server it started.
  const child = spawn('npm', ['start'], { env: { ...rest, ...env }, detached: true });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  return { child, output: () => output };
}

async function stop(child: ChildProcess) {
  if (child.exitCode !== null) return;
  const closed = once(child, 'close');
  process.kill(-child.pid!, 'SIGTERM');
  await closed;
}

test('npm start without DATABASE_URL stops with a message', async () => {
  const server = npmStart({});
  const [code] = await once(server.child, 'close');
  expect(code).toBe(1);
  expect(server.output()).toContain('DATABASE_URL is not set');
});

test('the server prepares an empty database, and starting it again keeps the data', async () => {
  const database = await freshDatabase();
  const env = { DATABASE_URL: database.url, PORT: '3188' };
  const api = await request.newContext({ baseURL: 'http://127.0.0.1:3188' });
  const account = { name: 'Ada', email: newEmail(), password: 'correct horse' };
  const listening = (server: ReturnType<typeof npmStart>) => expect.poll(server.output).toContain('is listening');
  let server = npmStart(env);
  try {
    await listening(server);
    expect((await api.post('/api/signup', { data: account })).status()).toBe(201);
    await stop(server.child);

    server = npmStart(env);
    await listening(server);
    expect((await api.post('/api/login', { data: account })).status()).toBe(200);
    expect((await api.get('/api/me')).status()).toBe(200);
  } finally {
    await stop(server.child);
    await api.dispose();
    await database.drop();
  }
});
