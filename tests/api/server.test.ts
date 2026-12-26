import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createSchema } from "../support/database.mjs";

// The built server, run as `npm start` runs it. `npm test` builds it first.
const running: ChildProcess[] = [];
let schema: Awaited<ReturnType<typeof createSchema>>;
beforeAll(async () => { schema = await createSchema(); });
afterAll(async () => {
  running.forEach((child) => child.kill("SIGKILL"));
  await schema?.drop();
});

const freePort = () => new Promise<number>((resolve) => {
  const server = createServer().listen(0, () => {
    const { port } = server.address() as AddressInfo;
    server.close(() => resolve(port));
  });
});

function start(env: Record<string, string>) {
  const { DATABASE_URL: _, PORT: __, LOGIN_MAX_FAILURES: ___, ...rest } = process.env;
  const child = spawn("node", ["dist/server/index.js"], { env: { ...rest, ...env } });
  running.push(child);
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  const exit = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
  const listening = async () => {
    for (let i = 0; i < 200 && !output.includes("listening"); i++) await new Promise((r) => setTimeout(r, 50));
    expect(output).toContain("listening");
  };
  return { child, exit, listening, output: () => output };
}

describe("the server process", () => {
  test("without DATABASE_URL it says why and exits", async () => {
    const server = start({});
    expect(await server.exit).not.toBe(0);
    expect(server.output()).toContain("DATABASE_URL");
  });

  test("with an unreachable database it says why and exits", async () => {
    const server = start({ DATABASE_URL: `postgres://x@127.0.0.1:${await freePort()}/x`, PORT: "0" });
    expect(await server.exit).toBe(1);
    expect(server.output()).toMatch(/database.*ECONNREFUSED/is);
  });

  test.each([["PORT", "abc"], ["LOGIN_MAX_FAILURES", "0"]])("with %s=%s it says why and exits", async (key, value) => {
    const server = start({ DATABASE_URL: schema.url, PORT: "0", [key]: value });
    expect(await server.exit).toBe(1);
    expect(server.output()).toContain(key);
  });

  test("prepares its tables, serves the app and the API on PORT, and stops on SIGTERM", async () => {
    const port = await freePort();
    const server = start({ DATABASE_URL: schema.url, PORT: String(port), LOGIN_MAX_FAILURES: "1" });
    await server.listening();
    const base = `http://127.0.0.1:${port}`;
    const page = await fetch(`${base}/boards/1`);
    expect(await page.text()).toContain('<div id="root">');
    expect(page.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect((await fetch(`${base}/api/me`)).status).toBe(401);
    expect((await fetch(`${base}/assets/missing.js`)).status).toBe(404);
    const login = () => fetch(`${base}/api/login`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@example.com", password: "whatever-1" }),
    });
    expect([(await login()).status, (await login()).status]).toEqual([401, 429]);
    server.child.kill("SIGTERM");
    expect(await server.exit).toBe(0);
  });
});
