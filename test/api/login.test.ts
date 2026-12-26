import pg from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { logIn, signUp, startApp, waitUntilReady } from "../support/app.js";
import { createBoard } from "../support/board.js";
import { createDatabase } from "../support/database.js";

let database: Awaited<ReturnType<typeof createDatabase>>;
let server: Awaited<ReturnType<typeof startApp>>;

beforeAll(async () => {
  database = await createDatabase();
  server = await startApp({ databaseUrl: database.url });
  await waitUntilReady(server.client());
});

afterAll(async () => {
  await server.close();
  await database.drop();
});

/** For what no request can do or show: the age of a session, and what is stored. */
async function sql(text: string, params: unknown[] = []) {
  const client = new pg.Client({ connectionString: database.url });
  await client.connect();
  try {
    return (await client.query(text, params)).rows;
  } finally {
    await client.end();
  }
}

const password = "correct horse";
const wrong = { status: 401, body: { error: "Wrong email or password" } };
const withCookie = (cookie: string) => server.client().request("GET", "/api/me", undefined, { cookie });

async function newUser() {
  const client = server.client();
  const user = await signUp(client);
  return { client, user };
}

describe("login", () => {
  test("answers 200 with the user and starts a session", async () => {
    const { user } = await newUser();
    const client = server.client();

    const response = await logIn(client, user.email);

    expect(response).toMatchObject({ status: 200, body: user });
    expect(response.body).toEqual(user);
    expect(response.headers.getSetCookie()[0]).toMatch(/; HttpOnly/i);
    expect(response.headers.getSetCookie()[0]).toMatch(/; SameSite=Lax/i);
    expect(await client.get("/api/me")).toMatchObject({ status: 200, body: user });
  });

  test("takes the email whatever its case and outer spaces", async () => {
    const { user } = await newUser();

    expect((await logIn(server.client(), `  ${user.email.toUpperCase()} `)).status).toBe(200);
  });

  test("answers the same for a wrong password and an unknown email", async () => {
    const { user } = await newUser();

    const badPassword = await logIn(server.client(), user.email, "correct horsf");
    const badEmail = await logIn(server.client(), "nobody@example.com");

    expect(badPassword).toMatchObject(wrong);
    expect(badEmail).toMatchObject(wrong);
    expect(badPassword.headers.getSetCookie()).toEqual([]);
    expect(badEmail.headers.getSetCookie()).toEqual([]);
  });

  test.each([
    ["no email", { password }, "email is required"],
    ["no password", { email: "a@example.com" }, "password is required"],
    ["an empty password", { email: "a@example.com", password: "" }, "password is required"],
    ["a number as password", { email: "a@example.com", password: 5 }, "password must be text"],
    ["a too long email", { email: "a".repeat(321), password }, "email is too long"],
  ])("answers 400 for %s", async (_case, body, error) => {
    expect(await server.client().post("/api/login", body)).toMatchObject({ status: 400, body: { error } });
  });

  test("takes an email of 320 characters", async () => {
    const email = `${"l".repeat(320 - "@example.com".length)}@example.com`;
    await server.client().post("/api/signup", { name: "Ada", email, password });

    expect(await logIn(server.client(), email)).toMatchObject({ status: 200, body: { email } });
  });

  test("sets a Secure cookie over HTTPS, at login and at renewal", async () => {
    const { user } = await newUser();
    const client = server.client();
    const https = { "x-forwarded-proto": "https" };

    const login = await logIn(client, user.email, password, https);
    const use = await client.request("GET", "/api/me", undefined, https);

    expect(login.headers.getSetCookie()[0]).toMatch(/; Secure/i);
    expect(use.headers.getSetCookie()[0]).toMatch(/; Secure/i);
    expect((await client.get("/api/me")).headers.getSetCookie()[0]).not.toMatch(/; Secure/i);
  });

  test("works for many logins of one user at the same time", async () => {
    const { user } = await newUser();
    const clients = Array.from({ length: 15 }, () => server.client());

    const responses = await Promise.all(clients.map((client) => logIn(client, user.email)));

    expect(responses.map((r) => r.status)).toEqual(Array(15).fill(200));
    expect(new Set(clients.map((client) => client.cookie())).size).toBe(15);
  });
});

describe("logout", () => {
  test("answers 204, ends the session on the server and removes the cookie", async () => {
    const { client } = await newUser();
    const cookie = client.cookie();

    const response = await client.post("/api/logout");

    expect(response.status).toBe(204);
    expect(response.headers.getSetCookie()[0]).toMatch(/^session=;.*Expires=Thu, 01 Jan 1970/i);
    expect(await withCookie(cookie)).toMatchObject({ status: 401, body: { error: "Not logged in" } });
  });

  test("leaves the user's other sessions", async () => {
    const { client, user } = await newUser();
    const other = server.client();
    await logIn(other, user.email);

    await client.post("/api/logout");

    expect((await other.get("/api/me")).status).toBe(200);
  });

  test("a request still under way at logout does not set the cookie again", async () => {
    const { client } = await newUser();
    const board = await createBoard(client, {});
    const holder = new pg.Client({ connectionString: database.url });
    await holder.connect();
    try {
      // Holds the request after its session is checked and before it is answered.
      await holder.query("BEGIN");
      await holder.query("LOCK TABLE boards IN ACCESS EXCLUSIVE MODE");
      const late = client.get("/api/boards");
      await vi.waitFor(async () => {
        const waiting = await sql("SELECT 1 FROM pg_locks WHERE NOT granted AND relation = 'boards'::regclass");
        expect(waiting).toHaveLength(1);
      });
      const cookie = client.cookie();

      expect((await client.request("POST", "/api/logout", undefined, { cookie })).status).toBe(204);
      await holder.query("COMMIT");

      const response = await late;
      expect(response).toMatchObject({ status: 200, body: [{ id: board.id }] });
      expect(response.headers.getSetCookie()).toEqual([]);
    } finally {
      await holder.end();
    }
  });

  test("answers 204 without a session, and touches no cookie", async () => {
    const response = await server.client().post("/api/logout");

    expect(response.status).toBe(204);
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});

describe("a session", () => {
  /** Moves every session of the user into the past. */
  const age = (userId: number, by: string) =>
    sql("UPDATE sessions SET last_used_at = last_used_at - $2::interval WHERE user_id = $1", [userId, by]);

  test("still works just before 30 days without use", async () => {
    const { client, user } = await newUser();
    await age(user.id, "29 days 23 hours 59 minutes");

    expect((await client.get("/api/me")).status).toBe(200);
  });

  test("no longer works after 30 days without use", async () => {
    const { client, user } = await newUser();
    await age(user.id, "30 days 1 minute");

    expect(await client.get("/api/me")).toMatchObject({ status: 401, body: { error: "Not logged in" } });
    expect((await client.get("/api/boards")).status).toBe(401);
    // Once ended, it stays ended.
    expect((await client.get("/api/me")).status).toBe(401);
  });

  test("is renewed by use, in the database and in the cookie", async () => {
    const { client, user } = await newUser();
    await age(user.id, "20 days");

    const used = await client.get("/api/boards");
    await age(user.id, "20 days");

    expect((await client.get("/api/me")).status).toBe(200);
    const cookie = used.headers.getSetCookie()[0]!;
    expect(cookie.startsWith(`${client.cookie()};`)).toBe(true);
    expect(cookie).toMatch(/Max-Age=2592000/);
    expect(cookie).toMatch(/; HttpOnly/i);
  });

  test("serves requests at the same time", async () => {
    const { client } = await newUser();

    const responses = await Promise.all(Array.from({ length: 20 }, () => client.get("/api/boards")));

    expect(responses.map((r) => r.status)).toEqual(Array(20).fill(200));
  });
});

test("the database holds only hashes of passwords and session tokens", async () => {
  const secret = "a password to look for";
  const client = server.client();
  const email = "hashes@example.com";
  await client.post("/api/signup", { name: "Ada", email, password: secret });
  const signUpToken = client.cookie().replace("session=", "");
  await logIn(client, email, secret);
  const loginToken = client.cookie().replace("session=", "");
  await logIn(server.client(), email, "a wrong one to look for");

  const stored = JSON.stringify([await sql("SELECT * FROM users"), await sql("SELECT * FROM sessions")]);

  for (const value of [secret, "a wrong one to look for", signUpToken, loginToken]) {
    expect(value).not.toBe("");
    expect(stored).not.toContain(value);
    expect(stored).not.toContain(Buffer.from(value).toString("base64"));
  }
  const [user] = await sql("SELECT password_hash FROM users WHERE email = $1", [email]);
  expect(user.password_hash).toMatch(/^[A-Za-z0-9+/]{22}==:[A-Za-z0-9+/]{86}==$/);
});
