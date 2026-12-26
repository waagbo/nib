import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import pg from "pg";

const entry = fileURLToPath(new URL("../../dist/server/index.js", import.meta.url));

export interface TestServer {
  url: string;
  /** Stops the server process and starts a new one against the same data. */
  restart(): Promise<void>;
  /** Makes a User a Member of a Board directly, as the API has no request for it yet. */
  addMember(boardId: number, userId: number): Promise<void>;
  /** Stops the server and drops its schema. */
  close(): Promise<void>;
}

/** Runs the built server against its own throwaway schema in DATABASE_URL. */
export async function startTestServer(): Promise<TestServer> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL must be set to run the tests");

  const schema = `taskboard_test_${randomBytes(6).toString("hex")}`;
  await runSql(databaseUrl, `create schema ${schema}`);
  const scopedUrl = new URL(databaseUrl);
  scopedUrl.searchParams.set("options", `-c search_path=${schema}`);

  let child: ChildProcess | undefined;

  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }

  async function start() {
    child = spawn(process.execPath, [entry], {
      env: { ...process.env, DATABASE_URL: scopedUrl.href, PORT: "0" },
      stdio: ["ignore", "pipe", "inherit"],
    });
    server.url = await listeningUrl(child);
  }

  const server: TestServer = {
    url: "",
    async restart() {
      await stop();
      await start();
    },
    async addMember(boardId, userId) {
      await runSql(scopedUrl.href, "insert into board_members (board_id, user_id) values ($1, $2)", [boardId, userId]);
    },
    async close() {
      await stop();
      await runSql(databaseUrl, `drop schema ${schema} cascade`);
    },
  };

  try {
    await start();
  } catch (error) {
    await server.close();
    throw error;
  }
  return server;
}

function listeningUrl(child: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let output = "";
    child.stdout!.on("data", (chunk) => {
      output += chunk;
      const port = /listening on port (\d+)/.exec(output)?.[1];
      if (port) resolve(`http://localhost:${port}`);
    });
    child.once("exit", (code) => reject(new Error(`Server exited with code ${code}`)));
  });
}

async function runSql(connectionString: string, sql: string, values?: unknown[]) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(sql, values);
  } finally {
    await client.end();
  }
}
