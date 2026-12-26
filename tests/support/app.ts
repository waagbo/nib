import type { FastifyInstance, InjectOptions } from "fastify";
import { buildApp, type AppOptions } from "../../src/server/app.js";
import { createSchema } from "./database.mjs";

export interface TestApp {
  app: FastifyInstance;
  databaseUrl: string;
  client(): Client;
  signedUp(name: string): Promise<Client & { user: { id: number; name: string; email: string } }>;
  close(): Promise<void>;
}

export interface Reply {
  status: number;
  body: any;
  headers: Record<string, any>;
  cookie?: string;
}

/** A browser stand-in: sends requests and keeps the session cookie. */
export class Client {
  cookie = "";
  constructor(private app: FastifyInstance) {}

  async send(options: InjectOptions): Promise<Reply> {
    const headers = { ...(options.headers as object), ...(this.cookie ? { cookie: this.cookie } : {}) };
    const res = await this.app.inject({ ...options, headers });
    const set = res.headers["set-cookie"];
    const cookie = Array.isArray(set) ? set[0] : set;
    if (cookie) this.cookie = cookie.split(";")[0].endsWith("=") ? "" : cookie.split(";")[0];
    const isJson = String(res.headers["content-type"]).includes("json");
    return { status: res.statusCode, body: isJson ? res.json() : res.body, headers: res.headers, cookie };
  }
  get(url: string) { return this.send({ method: "GET", url }); }
  post(url: string, body?: object) { return this.send({ method: "POST", url, payload: body }); }
  patch(url: string, body: object) { return this.send({ method: "PATCH", url, payload: body }); }
  delete(url: string) { return this.send({ method: "DELETE", url }); }
}

export async function startTestApp(
  options: Partial<AppOptions> & { wrapUrl?: (url: string) => string } = {},
): Promise<TestApp> {
  const schema = await createSchema();
  const { wrapUrl = (url: string) => url, ...rest } = options;
  const app = await buildApp({ databaseUrl: wrapUrl(schema.url), ...rest });
  let users = 0;
  return {
    app,
    databaseUrl: schema.url,
    client: () => new Client(app),
    async signedUp(name) {
      const client = new Client(app);
      const email = `${name.toLowerCase()}${++users}@example.com`;
      const res = await client.post("/api/signup", { name, email, password: "correct horse" });
      if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
      return Object.assign(client, { user: res.body });
    },
    async close() {
      await app.close();
      await schema.drop();
    },
  };
}
