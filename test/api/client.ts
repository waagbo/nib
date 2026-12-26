import { randomUUID } from "node:crypto";
import { afterAll } from "vitest";
import { buildApp } from "../../src/server/app.js";

export const databaseUrl = process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:5432/taskboard_test";

export async function startApp(options: Partial<Parameters<typeof buildApp>[0]> = {}) {
  const app = await buildApp({ databaseUrl, signupLimit: 10_000, ...options });
  afterAll(() => app.close());
  return app;
}

type App = Awaited<ReturnType<typeof startApp>>;

export const uniqueEmail = () => `${randomUUID()}@example.com`;

/** A browser: keeps the session cookie between requests. */
export function visitor(app: App, address = "127.0.0.1") {
  let cookie = "";
  async function send(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown) {
    const res = await app.inject({
      method,
      url,
      remoteAddress: address,
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      payload: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.cookies.find((c) => c.name === "session");
    if (set) cookie = set.value ? `session=${set.value}` : "";
    return { status: res.statusCode, body: res.body ? res.json() : undefined, res };
  }
  return {
    send,
    get: (url: string) => send("GET", url),
    post: (url: string, body?: unknown) => send("POST", url, body),
    patch: (url: string, body: unknown) => send("PATCH", url, body),
    delete: (url: string) => send("DELETE", url),
  };
}

export async function signedUp(app: App, name = "Ada") {
  const me = visitor(app);
  const email = uniqueEmail();
  const { status, body } = await me.post("/api/signup", { name, email, password: "correct horse" });
  if (status !== 201) throw new Error(`signup failed: ${status}`);
  return Object.assign(me, { user: body as { id: number; name: string; email: string } });
}
