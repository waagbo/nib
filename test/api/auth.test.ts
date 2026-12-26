import assert from "node:assert/strict";
import { test } from "node:test";
import { prepareTables } from "../../src/server/schema.js";
import { testServer } from "./helpers.js";

const server = testServer();
const account = { name: " Grace ", email: "Grace@Example.com", password: "password123" };

test("sign up, log out and log in again", async () => {
  const c = server.client();
  const signup = await c.send("POST", "/signup", account);
  assert.equal(signup.status, 201);
  assert.deepEqual(signup.body, { id: signup.body.id, name: "Grace", email: "grace@example.com" });
  assert.match(signup.setCookie!, /^session=[\w-]{43};.*HttpOnly; SameSite=Lax/);
  assert.deepEqual(await c.expect(200, "GET", "/me"), signup.body);

  await c.expect(204, "POST", "/logout");
  await c.expect(401, "GET", "/me");

  const login = await c.expect(200, "POST", "/login", { email: "GRACE@example.com", password: "password123" });
  assert.deepEqual(login, signup.body);
  await c.expect(200, "GET", "/me");
});

test("a cookie is worthless after logout, and after it expires", async () => {
  const c = await server.signUp();
  const login = await server
    .client()
    .send("POST", "/login", { email: c.user.email, password: "password123" });
  const cookie = login.setCookie!.split(";")[0]!;
  const other = server.client();
  assert.equal((await other.send("GET", "/me", undefined, { cookie })).status, 200);
  await other.send("POST", "/logout", undefined, { cookie });
  assert.equal((await other.send("GET", "/me", undefined, { cookie })).status, 401);

  await server.db().query("UPDATE sessions SET expires_at = now() - interval '1 second'");
  await c.expect(401, "GET", "/me");
});

test("the cookie is marked Secure behind a TLS proxy", async () => {
  const response = await server
    .client()
    .send("POST", "/signup", { ...account, email: "tls@example.com" }, { "x-forwarded-proto": "https" });
  assert.match(response.setCookie!, /; Secure/);
});

test("neither passwords nor session tokens are stored as they are", async () => {
  const c = server.client();
  const response = await c.send("POST", "/signup", { ...account, email: "stored@example.com" });
  const token = response.setCookie!.split(";")[0]!.split("=")[1]!;
  const rows = await server.db().query("SELECT * FROM users, sessions");
  const stored = JSON.stringify(rows.rows);
  assert.ok(!stored.includes("password123"));
  assert.ok(!stored.includes(token));
});

test("refuses a second account, wrong passwords and bad input", async () => {
  const c = server.client();
  const user = await server.signUp();
  await c.expect(409, "POST", "/signup", { ...account, email: user.user.email.toUpperCase() });
  const wrong = await c.expect(401, "POST", "/login", { email: user.user.email, password: "nope-nope" });
  const unknown = await c.expect(401, "POST", "/login", { email: "no@example.com", password: "nope-nope" });
  assert.deepEqual(wrong, unknown);
  for (const bad of [
    {},
    { ...account, name: "  " },
    { ...account, email: "not-an-email" },
    { ...account, password: "short" },
    { ...account, password: "x".repeat(201) },
    { ...account, name: "a\u0000b" },
    [],
  ]) {
    const body = await c.expect<{ error: string }>(400, "POST", "/signup", bad);
    assert.equal(typeof body.error, "string");
  }
});

test("errors are JSON, also for broken, huge and unknown requests", async () => {
  const c = server.client();
  assert.deepEqual(await c.expect(400, "POST", "/login", "{oops"), { error: "The body is not valid JSON" });
  await c.expect(413, "POST", "/login", { email: "x".repeat(200_000) });
  assert.deepEqual(await c.expect(404, "GET", "/nothing"), { error: "Not found" });
});

test("changes sent by another site are refused", async () => {
  const c = await server.signUp();
  for (const site of ["cross-site", "same-site"]) {
    const response = await c.send("POST", "/boards", { name: "x" }, { "sec-fetch-site": site });
    assert.equal(response.status, 403);
  }
  assert.deepEqual(await c.expect(200, "GET", "/boards"), []);
});

test("preparing the tables again keeps the data", async () => {
  const c = await server.signUp();
  await Promise.all([prepareTables(server.db()), prepareTables(server.db())]);
  await c.expect(200, "GET", "/me");
});
