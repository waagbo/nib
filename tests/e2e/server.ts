import { spawn } from 'node:child_process';
import { createTestDatabase } from '../database.js';

/** Runs the built app on a database of its own for the whole test run. */
export default async function setup() {
  const port = process.env.E2E_PORT ?? '3100';
  const database = await createTestDatabase();
  const server = spawn(process.execPath, ['dist/server/index.js'], {
    env: { ...process.env, DATABASE_URL: database.url, PORT: port },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exited = new Promise((resolve) => server.once('exit', resolve));
  const stop = async () => {
    server.kill('SIGTERM');
    await exited;
    await database.drop();
  };
  try {
    await new Promise<void>((resolve, reject) => {
      server.stdout.on('data', (data) => String(data).includes('listening') && resolve());
      void exited.then(() => reject(new Error(`The server did not start on port ${port}`)));
    });
  } catch (error) {
    await database.drop();
    throw error;
  }
  return stop;
}
