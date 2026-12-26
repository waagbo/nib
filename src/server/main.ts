import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { connect, migrate } from './db.js';
import { DEFAULT_RATE_LIMITS } from './rate-limit.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const port = Number(process.env.PORT || 3000);

/** A whole number above 0 from the environment, or the default when it is not set. */
function setting(name: string, otherwise: number): number {
  const value = process.env[name];
  if (!value) return otherwise;
  if (!/^[1-9]\d{0,8}$/.test(value)) {
    console.error(`${name} must be a whole number above 0`);
    process.exit(1);
  }
  return Number(value);
}
const { login, signup } = DEFAULT_RATE_LIMITS;
const rateLimits = {
  login: {
    max: setting('LOGIN_LIMIT', login.max),
    windowSeconds: setting('LOGIN_WINDOW_SECONDS', login.windowSeconds),
  },
  signup: {
    max: setting('SIGNUP_LIMIT', signup.max),
    windowSeconds: setting('SIGNUP_WINDOW_SECONDS', signup.windowSeconds),
  },
};

const sql = connect(url);
await migrate(sql);

const app = await buildApp({
  sql,
  secureCookies: process.env.NODE_ENV === 'production',
  webRoot: fileURLToPath(new URL('../web/', import.meta.url)),
  rateLimits,
  trustProxy: process.env.TRUST_PROXY,
}).catch((error: Error) => {
  // The one setting that building the app checks.
  if (!process.env.TRUST_PROXY) throw error;
  console.error(`TRUST_PROXY must list IP addresses or CIDR ranges: ${error.message}`);
  process.exit(1);
});
await app.listen({ port, host: '0.0.0.0' });
console.log(`Taskboard is listening on http://localhost:${port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    await sql.end({ timeout: 5 });
    process.exit(0);
  });
}
