import { randomBytes } from "node:crypto";
import pg from "pg";
import { startServer, type ServerOptions } from "../src/server/server.js";

/** An empty schema of its own inside the DATABASE_URL database. Only that schema is ever dropped. */
export async function emptyDatabase() {
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error("Set DATABASE_URL to a PostgreSQL database to run the tests");
  const schema = `test_${randomBytes(8).toString("hex")}`;
  const run = async (sql: string) => {
    const client = new pg.Client({ connectionString: base });
    await client.connect();
    try {
      await client.query(sql);
    } finally {
      await client.end();
    }
  };
  await run(`CREATE SCHEMA ${schema}`);
  const url = new URL(base);
  url.searchParams.set("options", `-c search_path=${schema}`);
  return { url: url.toString(), drop: () => run(`DROP SCHEMA ${schema} CASCADE`) };
}

/** A running server on an empty database. */
export async function testServer(options: Partial<ServerOptions> = {}) {
  const database = await emptyDatabase();
  const server = await startServer({ databaseUrl: database.url, port: 0, ...options });
  return {
    client: () => new Client(server.url),
    url: server.url,
    databaseUrl: database.url,
    close: async () => {
      await server.close();
      await database.drop();
    },
  };
}

type TestServer = Awaited<ReturnType<typeof testServer>>;

let people = 0;
/** A newly signed up User in a browser of their own. */
export async function signedUp(server: TestServer) {
  const browser = server.client();
  const email = `user${++people}@example.com`;
  const { body: user } = await browser.post("/api/signup", { name: `User ${people}`, email, password: "correct horse" });
  return { browser, user };
}

/** A Board and the browser of the Owner who just created it. */
export async function ownedBoard(server: TestServer, name = "Launch") {
  const owner = await signedUp(server);
  const { body: board } = await owner.browser.post("/api/boards", { name });
  return { ...owner, board, path: `/api/boards/${board.id}` };
}

/** A Member who is not the Owner of the Board at `path`, invited by its Owner. */
export async function addedMember(server: TestServer, owner: Client, path: string) {
  const member = await signedUp(server);
  const invited = await owner.post(`${path}/members`, { email: member.user.email });
  if (invited.status !== 201) throw new Error(`Invitation failed with ${invited.status}`);
  return member;
}

/** What any request about a Board answers to someone who is not a Member of it. */
export const notFound = { status: 404, body: { error: "That board is no longer available" } };

/** Behaves like one browser: keeps the session cookie between requests. */
export class Client {
  cookie = "";
  constructor(private baseUrl: string) {}

  async request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(this.baseUrl + path, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    const setCookie = response.headers.getSetCookie()[0] ?? "";
    if (setCookie) this.cookie = setCookie.split(";")[0]!;
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : undefined, setCookie };
  }

  get = (path: string) => this.request("GET", path);
  post = (path: string, body?: unknown) => this.request("POST", path, body);
  patch = (path: string, body?: unknown) => this.request("PATCH", path, body);
  delete = (path: string) => this.request("DELETE", path);
}
