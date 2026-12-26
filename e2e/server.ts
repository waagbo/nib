import { spawn } from 'node:child_process';
import { createTestSchema } from '../test/schema.js';

const schema = await createTestSchema();
const server = spawn('npm', ['start'], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: schema.url },
  // Its own process group, so that one signal stops npm and the server.
  detached: true,
});

const stop = () => {
  if (server.exitCode === null) process.kill(-server.pid!, 'SIGTERM');
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

server.on('exit', async (code) => {
  await schema.drop();
  process.exit(code ?? 0);
});
