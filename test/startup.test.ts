import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startServer } from "../src/server/server.js";
import { Client, emptyDatabase } from "./support.js";

let database: Awaited<ReturnType<typeof emptyDatabase>>;
beforeAll(async () => {
  database = await emptyDatabase();
});
afterAll(() => database.drop());

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

/** Runs the server's entry point as `npm start` does, configured by the environment alone. */
async function runMain(env: Record<string, string>) {
  const child = spawn(process.execPath, ["--import", "tsx", "src/server/main.ts"], {
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  const exited = new Promise<number | null>((resolve) => child.on("exit", resolve));
  const listening = new Promise<void>((resolve, reject) => {
    const read = (chunk: Buffer) => {
      output += chunk;
      if (output.includes("listening")) resolve();
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    void exited.then(() => reject(new Error(output)));
  });
  return { listening, exited, output: () => output, stop: () => (child.kill(), exited) };
}

describe("starting", () => {
  it("prepares an empty database, and starts again on the prepared one without losing anything", async () => {
    const user = { name: "Ada", email: "ada@example.com", password: "correct horse" };

    const first = await startServer({ databaseUrl: database.url, port: 0 });
    expect((await new Client(first.url).post("/api/signup", user)).status).toBe(201);
    await first.close();

    const again = await startServer({ databaseUrl: database.url, port: 0 });
    expect((await new Client(again.url).post("/api/login", user)).status).toBe(200);
    await again.close();
  });

  it("copes with two servers preparing the same empty database at once", async () => {
    const shared = await emptyDatabase();
    const servers = await Promise.all([1, 2].map(() => startServer({ databaseUrl: shared.url, port: 0 })));
    await Promise.all(servers.map((server) => server.close()));
    await shared.drop();
  });

  it("reads DATABASE_URL and PORT from the environment", async () => {
    const port = await freePort();
    const main = await runMain({ DATABASE_URL: database.url, PORT: String(port) });
    try {
      await main.listening;
      expect((await new Client(`http://127.0.0.1:${port}`).get("/api/me")).status).toBe(401);
    } finally {
      await main.stop();
    }
  });

  it.each([
    ["DATABASE_URL is missing", { DATABASE_URL: "" }, "DATABASE_URL"],
    ["PORT isn't a port number", { PORT: "http" }, "PORT"],
  ])("stops with a message when %s", async (_case, env, mentioned) => {
    const main = await runMain({ DATABASE_URL: database.url, ...env });
    main.listening.catch(() => {});
    expect(await main.exited).toBe(1);
    expect(main.output()).toContain(mentioned);
  });
});
