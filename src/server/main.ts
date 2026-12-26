import { createApp } from "./app.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("Set DATABASE_URL, for example postgres://user:password@localhost:5432/taskboard");
  process.exit(1);
}

/** Says what to set, and stops: a setting that is misread would weaken the login pause. */
function refuse(message: string): never {
  console.error(message);
  process.exit(1);
}

// An unset value leaves the default of `createApp`.
const attempts = process.env.LOGIN_ATTEMPTS || undefined;
if (attempts !== undefined && !/^[1-9]\d*$/.test(attempts)) refuse("Set LOGIN_ATTEMPTS to a whole number of at least 1");

const proxy = process.env.TRUST_PROXY || undefined;
if (proxy !== undefined && !["true", "false", "1", "0"].includes(proxy)) refuse("Set TRUST_PROXY to true or false");

const app = await createApp({
  databaseUrl,
  loginAttempts: attempts === undefined ? undefined : Number(attempts),
  trustProxy: proxy === undefined ? undefined : proxy === "true" || proxy === "1",
  log: true,
});
await app.listen({ port: Number(process.env.PORT || 3000), host: "0.0.0.0" });

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}
