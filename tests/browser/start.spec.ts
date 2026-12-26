import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createTestDatabase } from '../database.js';
import { expect, test } from './fixtures.js';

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
