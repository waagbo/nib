import { startServer } from './server.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

/** A setting that cannot be understood stops the start, so that it is not silently ignored. */
function setting<T>(name: string, whenNotSet: T, read: (value: string) => T | undefined, mustBe: string): T {
  const value = process.env[name];
  if (!value) return whenNotSet;
  const understood = read(value);
  if (understood !== undefined) return understood;
  console.error(`${name} must be ${mustBe}.`);
  process.exit(1);
}

const server = await startServer({
  databaseUrl,
  port: Number(process.env.PORT || 3000),
  loginFailureLimit: setting(
    'LOGIN_FAILURE_LIMIT',
    undefined,
    (value) => (/^[1-9]\d*$/.test(value) ? Number(value) : undefined),
    'a whole number of 1 or more',
  ),
  trustProxy: setting(
    'TRUST_PROXY',
    false,
    (value) => ({ true: true, '1': true, false: false, '0': false })[value],
    'true or false',
  ),
});
console.log(`Taskboard is listening on ${server.url}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void server.close().then(() => process.exit(0)));
}
