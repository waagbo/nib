import { buildApp } from "./app.js";

function fail(reason: string): never {
  console.error(reason);
  process.exit(1);
}

function wholeNumber(name: string, fallback: number, min: number, max: number) {
  const value = process.env[name];
  if (value === undefined || value === "") return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    fail(`${name} must be a whole number from ${min} to ${max}, not "${value}"`);
  }
  return number;
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) fail("DATABASE_URL is not set. Set it to the address of a PostgreSQL database.");
const port = wholeNumber("PORT", 3000, 0, 65535);
const loginMaxFailures = wholeNumber("LOGIN_MAX_FAILURES", 10, 1, 1_000_000);

const app = await buildApp({ databaseUrl, loginMaxFailures }).catch((error) => {
  // An AggregateError, from a host with several addresses, has no message of its own.
  const reason = error.message || error.errors?.map((e: Error) => e.message).join("; ") || String(error);
  return fail(`Cannot prepare the database: ${reason}`);
});

await app.listen({ port, host: "0.0.0.0" }).catch((error) => fail(`Cannot listen on port ${port}: ${error.message}`));
console.log(`Taskboard is listening on port ${port}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}
