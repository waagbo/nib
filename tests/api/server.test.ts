import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase } from '../database.js';
import { databaseProxy } from '../proxy.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
let database: Awaited<ReturnType<typeof createTestDatabase>>;
beforeAll(async () => { database = await createTestDatabase(); });
afterAll(async () => { await database.drop(); });

const running: ChildProcess[] = [];
afterAll(() => running.forEach((child) => child.kill('SIGKILL')));

/** Starts the server as a process of its own, as `npm start` does. */
function start(env: Record<string, string | undefined>) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], {
    cwd: root,
    env: { ...process.env, PORT: '0', LOGIN_ATTEMPT_LIMIT: undefined, DATABASE_URL: database.url, ...env },
  });
  running.push(child);
  let output = '';
  const listening = new Promise<string>((resolve) => {
    const read = (data: Buffer) => {
      output += data;
      const port = output.match(/listening on port (\d+)/)?.[1];
      if (port) resolve(`http://127.0.0.1:${port}`);
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
  });
  const exit = new Promise<{ code: number | null; output: string }>((resolve) =>
    child.on('close', (code) => resolve({ code, output })),
  );
  return { child, listening, exit };
}

describe('starting the server', () => {
  it('prepares an empty database, also when two start at once, and stops on SIGTERM', async () => {
    const servers = [start({}), start({})];
    for (const server of servers) {
      const base = await server.listening;
      expect((await fetch(`${base}/api/me`)).status).toBe(401);
      server.child.kill('SIGTERM');
      expect((await server.exit).code).toBe(0);
    }
  });

  it('takes the login limit from LOGIN_ATTEMPT_LIMIT', async () => {
    const server = start({ LOGIN_ATTEMPT_LIMIT: '1' });
    const base = await server.listening;
    const login = async () =>
      (await fetch(`${base}/api/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'nobody@example.com', password: 'wrong horse' }),
      })).status;
    expect([await login(), await login()]).toEqual([401, 429]);
    server.child.kill('SIGTERM');
    await server.exit;
  });

  it.each([
    ['no DATABASE_URL', { DATABASE_URL: undefined }, /DATABASE_URL is not set/],
    ['a database that refuses', { DATABASE_URL: 'postgres://u:secretword@127.0.0.1:1/x' }, /Cannot reach the database/],
    ['a limit that is not a number', { LOGIN_ATTEMPT_LIMIT: 'ten' }, /LOGIN_ATTEMPT_LIMIT must be a whole number/],
    ['a port that is not a number', { PORT: 'http' }, /PORT must be/],
  ])('exits with a clear message for %s', async (_what, env, message) => {
    const { code, output } = await start(env).exit;
    expect(code).toBe(1);
    expect(output).toMatch(message);
    expect(output).not.toContain('secretword');
    expect(output).not.toMatch(/\n\s+at /);
  });

  it('gives up on a database that does not answer', async () => {
    const proxy = await databaseProxy(database.url);
    proxy.silent();
    const { code, output } = await start({ DATABASE_URL: proxy.url }).exit;
    proxy.close();
    expect(code).toBe(1);
    expect(output).toMatch(/Cannot reach the database/);
  });
});
