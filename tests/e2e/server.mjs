// Starts the built app with `npm start`, on a schema of its own that is dropped on exit.
import { spawn } from 'node:child_process';
import { createTestSchema } from '../database.ts';

const schema = await createTestSchema();
// Its own process group, so that stopping it reaches the server under npm.
const app = spawn('npm', ['start'], {
  stdio: 'inherit',
  detached: true,
  env: { ...process.env, DATABASE_URL: schema.url },
});

const stop = () => {
  if (app.exitCode === null && app.signalCode === null) process.kill(-app.pid, 'SIGTERM');
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

app.on('exit', async (code) => {
  await schema.drop();
  process.exit(code ?? 0);
});
