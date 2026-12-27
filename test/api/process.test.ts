import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createDatabase } from "../support/database.js";

// The server as `npm start` runs it, built here so that no build is needed first.
const root = fileURLToPath(new URL("../../", import.meta.url));
const out = `${root}node_modules/.cache/taskboard-process-test`;

let database: Awaited<ReturnType<typeof createDatabase>>;
let child: ChildProcess | undefined;

beforeAll(async () => {
  execFileSync(`${root}node_modules/.bin/tsc`, ["-p", "tsconfig.server.json", "--outDir", out], { cwd: root });
  cpSync(`${root}src/server/migrations`, `${out}/server/migrations`, { recursive: true });
  database = await createDatabase();
}, 60_000);

afterEach(() => void child?.kill("SIGKILL"));
afterAll(() => database.drop());

function start(env: Record<string, string>, nodeOptions: string[] = []) {
  const { PORT: _port, DATABASE_URL: _url, LOGIN_ATTEMPTS: _attempts, TRUST_PROXY: _proxy, ...rest } = process.env;
  child = spawn(process.execPath, [...nodeOptions, `${out}/server/main.js`], { env: { ...rest, ...env } });
  let output = "";
  child.stdout!.on("data", (data) => (output += data));
  child.stderr!.on("data", (data) => (output += data));
  const exit = new Promise<{ code: number | null; signal: string | null }>((resolve) =>
    child!.on("exit", (code, signal) => resolve({ code, signal })),
  );
  return { exit, output: () => output };
}

test.each(["SIGTERM", "SIGINT"] as const)("without PORT it listens on 3000, and %s ends it cleanly", async (signal) => {
  const server = start({ DATABASE_URL: database.url });

  await vi.waitFor(() => expect(server.output()).toMatch(/Server listening at http:\/\/[\d.]+:3000"/), {
    timeout: 10_000,
  });
  await vi.waitFor(async () => expect((await fetch("http://127.0.0.1:3000/api/me")).status).toBe(401), {
    timeout: 10_000,
  });
  child!.kill(signal);

  expect(await server.exit).toEqual({ code: 0, signal: null });
});

// In a container the server is process 1, which a signal without a handler does
// not end: `docker stop` then waits 10 seconds and kills it.
test.each(["SIGTERM", "SIGINT"])("%s while it still loads ends it cleanly", async (signal) => {
  // Sends the signal at the moment the server asks for its app, before it can listen.
  const hook = `import { registerHooks } from "node:module";
    registerHooks({
      resolve(specifier, context, next) {
        if (specifier === "./app.js") process.kill(process.pid, "${signal}");
        return next(specifier, context);
      },
    });`;
  const server = start({ DATABASE_URL: database.url }, ["--import", `data:text/javascript,${encodeURIComponent(hook)}`]);

  expect(await server.exit).toEqual({ code: 0, signal: null });
});

test("LOGIN_ATTEMPTS and TRUST_PROXY set the login pause", async () => {
  start({ DATABASE_URL: database.url, PORT: "3000", LOGIN_ATTEMPTS: "1", TRUST_PROXY: "true" });
  const logIn = async (address: string) => {
    const response = await fetch("http://127.0.0.1:3000/api/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": address },
      body: JSON.stringify({ email: "nobody@example.com", password: "wrong" }),
    });
    return response.status;
  };
  await vi.waitFor(async () => expect((await fetch("http://127.0.0.1:3000/api/me")).status).toBe(401), {
    timeout: 10_000,
  });

  expect(await logIn("203.0.113.1")).toBe(401);
  expect(await logIn("203.0.113.1")).toBe(429);
  expect(await logIn("203.0.113.2")).toBe(401);
});

/** Starts the server and tries to log in from `address`, as a proxy would report it. */
async function startForLogin(env: Record<string, string>) {
  start({ DATABASE_URL: database.url, PORT: "3000", ...env });
  await vi.waitFor(async () => expect((await fetch("http://127.0.0.1:3000/api/me")).status).toBe(401), {
    timeout: 10_000,
  });
  return async (email: string, address: string) => {
    const response = await fetch("http://127.0.0.1:3000/api/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": address },
      body: JSON.stringify({ email, password: "wrong" }),
    });
    return response.status;
  };
}

test.each([
  ["1", 401],
  ["0", 429],
  ["false", 429],
])("TRUST_PROXY=%s", async (value, other) => {
  const logIn = await startForLogin({ LOGIN_ATTEMPTS: "1", TRUST_PROXY: value });

  expect(await logIn("nobody@example.com", "203.0.113.1")).toBe(401);
  expect(await logIn("nobody@example.com", "203.0.113.2")).toBe(other);
});

test("without the settings, 10 wrong passwords pause, and the proxy header is ignored", async () => {
  const logIn = await startForLogin({});

  const statuses = [];
  for (let i = 0; i < 11; i++) statuses.push(await logIn("nobody@example.com", `203.0.113.${i}`));

  expect(statuses).toEqual([...Array(10).fill(401), 429]);
});

test.each([
  ["LOGIN_ATTEMPTS", "0"],
  ["LOGIN_ATTEMPTS", "ten"],
  ["TRUST_PROXY", "yes please"],
])("with %s=%s it says what to set and exits", async (name, value) => {
  const server = start({ DATABASE_URL: database.url, [name]: value });

  expect(await server.exit).toEqual({ code: 1, signal: null });
  expect(server.output()).toContain(`Set ${name} to`);
});

test("without DATABASE_URL it says so and exits", async () => {
  const server = start({});

  expect(await server.exit).toEqual({ code: 1, signal: null });
  expect(server.output()).toContain("Set DATABASE_URL");
});
