import type { AddressInfo } from "node:net";
import { expect, vi } from "vitest";
import { createApp, type AppOptions } from "../../src/server/app.js";

export async function startApp(options: AppOptions) {
  const app = await createApp(options);
  await app.listen({ port: 0, host: "127.0.0.1" });
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  return { base, client: () => createClient(base), close: () => app.close() };
}

/** An HTTP client that keeps its cookie, like one browser. */
export function createClient(base: string) {
  let cookie = "";
  async function request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const setCookie = response.headers.getSetCookie()[0];
    if (setCookie) cookie = setCookie.split(";")[0]!;
    const text = await response.text();
    const json = response.headers.get("content-type")?.includes("application/json");
    return { status: response.status, headers: response.headers, body: json ? JSON.parse(text) : text };
  }
  return {
    request,
    get: (path: string) => request("GET", path),
    post: (path: string, body?: unknown) => request("POST", path, body),
    cookie: () => cookie,
  };
}

export type Client = ReturnType<typeof createClient>;

let users = 0;

export async function signUp(client: Client, name = "Ada") {
  const email = `${name.toLowerCase()}.${++users}@example.com`;
  const response = await client.post("/api/signup", { name, email, password: "correct horse" });
  expect(response.status).toBe(201);
  return response.body as { id: number; name: string; email: string };
}

/** Logs in with the password that `signUp` gives, unless another is named. */
export const logIn = (
  client: Client,
  email: string,
  password = "correct horse",
  headers: Record<string, string> = {},
) => client.request("POST", "/api/login", { email, password }, headers);

/** Waits until the server has prepared its tables. */
export async function waitUntilReady(client: Client): Promise<void> {
  await vi.waitFor(async () => expect((await client.get("/api/me")).status).not.toBe(503), {
    timeout: 10_000,
    interval: 50,
  });
}
