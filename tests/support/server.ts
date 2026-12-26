import { spawn } from 'node:child_process';

/** Runs `npm start` as a person would, and waits until it answers. */
export async function startServer(env: { DATABASE_URL: string; PORT?: string }) {
  const url = `http://localhost:${env.PORT ?? 3000}`;
  if (await answers(url)) throw new Error(`Something else is already serving ${url}`);
  const { PORT: _inherited, ...rest } = process.env;
  const child = spawn('npm', ['start'], {
    env: { ...rest, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
    // Its own process group, so that stopping it also stops the server npm started.
    detached: true,
  });
  // The server writes to this pipe too, so it closes only when the server has gone, which can
  // be after npm has. (Signalling the group would not tell: an unreaped process still counts.)
  child.stdout.resume();
  const closed = new Promise<void>((resolve) => child.once('close', () => resolve()));

  async function stop() {
    if (child.exitCode === null && child.signalCode === null) process.kill(-child.pid!, 'SIGTERM');
    await closed;
  }

  const deadline = Date.now() + 20_000;
  while (!(await answers(url))) {
    if (child.exitCode !== null || Date.now() > deadline) {
      await stop();
      throw new Error('the server did not start');
    }
    await pause(100);
  }
  return { url, stop };
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const answers = (url: string) =>
  fetch(`${url}/api/me`).then(
    () => true,
    () => false,
  );
