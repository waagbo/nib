import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Makes an empty database next to the one in DATABASE_URL, and starts the server on it
 * as its own process. `stop` ends the server and drops the database.
 */
export async function startServer(entry: string[] = ['--import', 'tsx', 'src/server/index.ts']) {
  const adminUrl = process.env.DATABASE_URL;
  if (!adminUrl) throw new Error('Set DATABASE_URL. Its user must be allowed to create databases.');

  const name = `taskboard_test_${randomBytes(6).toString('hex')}`;
  await run(adminUrl, `CREATE DATABASE ${name}`);
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const drop = () => run(adminUrl, `DROP DATABASE ${name} WITH (FORCE)`);

  const server = spawn(process.execPath, entry, {
    cwd: root,
    env: { ...process.env, DATABASE_URL: url.href, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exited = new Promise<void>((resolve) => server.once('exit', () => resolve()));
  const stop = async () => {
    server.kill('SIGTERM');
    await exited;
    await drop();
  };

  try {
    const baseUrl = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('The server did not start in 20 s')), 20_000);
      server.stdout.on('data', (chunk: Buffer) => {
        const match = /http:\/\/localhost:\d+/.exec(chunk.toString());
        if (match) {
          clearTimeout(timeout);
          resolve(match[0]);
        }
      });
      void exited.then(() => reject(new Error('The server stopped while starting')));
    });
    return { baseUrl, databaseUrl: url.href, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

async function run(connectionString: string, sql: string) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}
