import { inject } from "vitest";
import { startServer } from "../src/server/app.js";

export type TestServer = Awaited<ReturnType<typeof start>>;

export async function start() {
  const app = await startServer({ databaseUrl: inject("databaseUrl"), port: 0 });
  const { port } = app.server.address() as { port: number };
  return { origin: `http://127.0.0.1:${port}`, close: () => app.close() };
}

/** A browser's view of the server: requests in, status and body out, cookie kept. */
export function visitor(server: TestServer) {
  let cookie = "";
  return {
    get cookie() {
      return cookie;
    },
    set cookie(value: string) {
      cookie = value;
    },
    async request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
      const response = await fetch(server.origin + path, {
        method,
        headers: {
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...(cookie ? { cookie } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      });
      const setCookie = response.headers.get("set-cookie");
      if (setCookie) cookie = setCookie.split(";")[0]!;
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : undefined, setCookie };
    },
  };
}

let count = 0;
export function newEmail() {
  count += 1;
  return `user${count}.${Date.now()}@example.com`;
}

/** A new User, logged in. */
export async function signUp(server: TestServer, name = "Ada") {
  const user = visitor(server);
  const { body } = await user.request("POST", "/api/signup", { name, email: newEmail(), password: "correct horse" });
  return { user, body };
}

/** A new Board and its Owner. */
export async function createBoard(server: TestServer) {
  const owner = await signUp(server);
  const { body: board } = await owner.user.request("POST", "/api/boards", { name: "Launch" });
  return { ...owner, board, path: `/api/boards/${board.id}` };
}
