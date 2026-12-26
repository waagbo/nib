import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { expect, request, test } from '@playwright/test';
import { freshDatabase, testDatabaseUrl } from '../database.js';
import { newAddress, newEmail } from './helpers.js';

// These start servers of their own, on their own port, so one after the other.
test.describe.configure({ mode: 'serial' });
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

test('npm start with a TRUST_PROXY that means nothing stops with a message', async () => {
  const server = npmStart({ DATABASE_URL: testDatabaseUrl, PORT: '3188', TRUST_PROXY: 'yes' });
  const [code] = await once(server.child, 'close');
  expect(code).toBe(1);
  expect(server.output()).toContain('TRUST_PROXY must be 1');
});

test('the session cookie is Secure over HTTPS as a trusted proxy tells it, and only then', async () => {
  const signUp = async (baseURL: string, extraHTTPHeaders: Record<string, string>) => {
    const api = await request.newContext({ baseURL, extraHTTPHeaders });
    const answer = await api.post('/api/signup', { data: { name: 'Ada', email: newEmail(), password: 'correct horse' } });
    expect(answer.status()).toBe(201);
    await api.dispose();
    return answer.headers()['set-cookie']!;
  };
  const headers = { 'x-forwarded-proto': 'https', 'x-forwarded-for': newAddress() };
  // The shared server is started with TRUST_PROXY=1.
  expect(await signUp(test.info().project.use.baseURL!, headers)).toContain('; Secure');

  // Without the variable, and with the value that says there is no proxy.
  const withoutProxy: Record<string, string>[] = [{}, { TRUST_PROXY: '0' }];
  for (const env of withoutProxy) {
    const server = npmStart({ ...env, DATABASE_URL: testDatabaseUrl, PORT: '3188' });
    try {
      await expect.poll(server.output).toContain('is listening');
      expect(await signUp('http://127.0.0.1:3188', headers)).not.toContain('Secure');
    } finally {
      await stop(server.child);
    }
  }
});

test('the server prepares an empty database, and starting it again keeps the data', async () => {
  const database = await freshDatabase();
  const env = { DATABASE_URL: database.url, PORT: '3188' };
  const api = await request.newContext({ baseURL: 'http://127.0.0.1:3188' });
  const ada = { name: 'Ada', email: newEmail(), password: 'correct horse' };
  const listening = (server: ReturnType<typeof npmStart>) => expect.poll(server.output).toContain('is listening');
  let server = npmStart(env);
  try {
    await listening(server);
    expect((await api.post('/api/signup', { data: ada })).status()).toBe(201);
    await stop(server.child);

    server = npmStart(env);
    await listening(server);
    expect((await api.post('/api/login', { data: ada })).status()).toBe(200);
    expect((await api.get('/api/me')).status()).toBe(200);
  } finally {
    await stop(server.child);
    await api.dispose();
    await database.drop();
  }
});
