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

function start(env: Record<string, string>) {
  const { PORT: _port, DATABASE_URL: _url, LOGIN_ATTEMPTS: _attempts, TRUST_PROXY: _proxy, ...rest } = process.env;
  child = spawn(process.execPath, [`${out}/server/main.js`], { env: { ...rest, ...env } });
  let output = "";
  child.stdout!.on("data", (data) => (output += data));
  child.stderr!.on("data", (data) => (output += data));
  const exit = new Promise<{ code: number | null; signal: string | null }>((resolve) =>
    child!.on("exit", (code, signal) => resolve({ code, signal })),
  );
  return { exit, output: () => output };
}

test("without PORT it listens on 3000, and SIGTERM ends it cleanly", async () => {
  const server = start({ DATABASE_URL: database.url });

  await vi.waitFor(() => expect(server.output()).toMatch(/Server listening at http:\/\/[\d.]+:3000"/), {
    timeout: 10_000,
  });
  await vi.waitFor(async () => expect((await fetch("http://127.0.0.1:3000/api/me")).status).toBe(401), {
    timeout: 10_000,
  });
  child!.kill("SIGTERM");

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
