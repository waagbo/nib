import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { runSql } from "../support/database.mjs";
import { startTestApp, type TestApp } from "../support/app.js";

let t: TestApp;
beforeAll(async () => { t = await startTestApp({ loginMaxFailures: 3 }); });
afterAll(async () => { await t?.close(); });

const password = "correct horse";
const signup = (email: string, over: object = {}) =>
  t.client().post("/api/signup", { name: "Ada", email, password, ...over });

describe("sign-up", () => {
  test("creates the user and logs in", async () => {
    const c = t.client();
    const res = await c.post("/api/signup", { name: "  Ada  ", email: " Ada@Example.com ", password });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(Number), name: "Ada", email: "Ada@Example.com" });
    expect((await c.get("/api/me")).body).toEqual(res.body);
  });

  test("refuses a registered email, without regard to case", async () => {
    await signup("dup@example.com");
    const res = await signup("DUP@Example.COM");
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already/i);
  });

  test("two sign-ups with one email at once give one account", async () => {
    const replies = await Promise.all([signup("race@example.com"), signup("Race@example.com")]);
    expect(replies.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  test.each([
    ["an empty name", { name: "   " }],
    ["a name of 101 characters", { name: "x".repeat(101) }],
    ["a password of 7 characters", { password: "1234567" }],
    ["a password of 201 characters", { password: "x".repeat(201) }],
    ["an email of 255 characters", { email: `${"x".repeat(243)}@example.com` }],
    ["an empty email", { email: " " }],
    ["a name that is not text", { name: 5 }],
    ["a name with a NUL character", { name: "a\u0000b" }],
  ])("refuses %s", async (_, over) => {
    const res = await signup("limits@example.com", over);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  test("accepts the longest allowed values, counted in characters", async () => {
    const res = await signup(`${"x".repeat(242)}@example.com`, {
      name: "🙂".repeat(100),
      password: "p".repeat(200),
    });
    expect(res.status).toBe(201);
  });
});

describe("login and logout", () => {
  test("logs in with the email in any case", async () => {
    await signup("case@example.com");
    const c = t.client();
    const res = await c.post("/api/login", { email: "CASE@example.com", password });
    expect(res.status).toBe(200);
    expect((await c.get("/api/me")).body.email).toBe("case@example.com");
  });

  test("a wrong password and an unknown email answer the same", async () => {
    await signup("same@example.com");
    const wrong = await t.client().post("/api/login", { email: "same@example.com", password: "nope-nope" });
    const unknown = await t.client().post("/api/login", { email: "who@example.com", password: "nope-nope" });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(unknown.body);
  });

  test("logout ends the session on the server", async () => {
    const c = t.client();
    await c.post("/api/signup", { name: "Ada", email: "out@example.com", password });
    const stolen = c.cookie;
    expect((await c.post("/api/logout")).status).toBe(204);
    c.cookie = stolen;
    expect((await c.get("/api/me")).status).toBe(401);
  });

  test("a login lasts 30 days from when it was made", async () => {
    const c = t.client();
    const res = await c.post("/api/signup", { name: "Ada", email: "old@example.com", password });
    expect(res.cookie).toMatch(/Max-Age=2592000/);
    const age = (days: string) =>
      runSql(t.databaseUrl, `UPDATE sessions SET expires_at = expires_at - interval '${days}' WHERE user_id = $1`, [res.body.id]);
    await age("29 days");
    expect((await c.get("/api/me")).status).toBe(200);
    await age("2 days");
    expect((await c.get("/api/me")).status).toBe(401);
  });

  test("refuses further logins after too many failures, until they are old", async () => {
    await signup("locked@example.com");
    const login = (pw: string, email = "locked@example.com") => t.client().post("/api/login", { email, password: pw });
    for (let i = 0; i < 3; i++) expect((await login("wrong-wrong")).status).toBe(401);
    expect((await login(password)).status).toBe(429);
    expect((await login(password, "LOCKED@example.com")).status).toBe(429);
    await runSql(t.databaseUrl, "UPDATE login_failures SET failed_at = failed_at - interval '16 minutes'");
    expect((await login(password)).status).toBe(200);
  });

  test("guesses sent at once cannot pass the limit", async () => {
    const replies = await Promise.all(
      Array.from({ length: 10 }, () =>
        t.client().post("/api/login", { email: "burst@example.com", password: "wrong-wrong" })),
    );
    expect(replies.filter((r) => r.status === 401)).toHaveLength(3);
    expect(replies.filter((r) => r.status === 429)).toHaveLength(7);
  });
});

describe("cookies and requests", () => {
  test("the session cookie is HttpOnly and Lax, and Secure only over HTTPS", async () => {
    const plain = await signup("plain@example.com");
    expect(plain.cookie).toMatch(/HttpOnly/);
    expect(plain.cookie).toMatch(/SameSite=Lax/);
    expect(plain.cookie).not.toMatch(/Secure/);
    const https = await t.client().send({
      method: "POST", url: "/api/login", headers: { "x-forwarded-proto": "https" },
      payload: { email: "plain@example.com", password },
    });
    expect(https.cookie).toMatch(/Secure/);
  });

  test("the database holds no session token", async () => {
    const c = t.client();
    await c.post("/api/signup", { name: "Ada", email: "hash@example.com", password });
    const token = c.cookie.split("=")[1];
    const rows = await runSql(t.databaseUrl, "SELECT row_to_json(s)::text AS row FROM sessions s");
    expect(token.length).toBeGreaterThan(30);
    expect(rows.rows.map((r: any) => r.row).join()).not.toContain(token);
  });

  test.each(["application/x-www-form-urlencoded", "text/plain", "multipart/form-data; boundary=x"])(
    "refuses a body of type %s", async (type) => {
      const res = await t.client().send({
        method: "POST", url: "/api/login", headers: { "content-type": type }, payload: "email=a&password=b",
      });
      expect(res.status).toBe(400);
    });

  test("refuses broken JSON with a JSON error", async () => {
    const res = await t.client().send({
      method: "POST", url: "/api/login", headers: { "content-type": "application/json" }, payload: "{",
    });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  test("every answer carries security headers", async () => {
    for (const res of [await t.client().get("/api/me"), await t.client().get("/api/nothing")]) {
      expect(res.headers["content-security-policy"]).toContain("default-src 'self'");
      expect(res.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["referrer-policy"]).toBe("no-referrer");
      expect(res.headers["cache-control"]).toBe("no-store");
    }
  });

  test.each(["/%", "/api/boards/%zz"])("the broken address %s gets a JSON error with the security headers", async (url) => {
    const res = await t.client().get(url);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect(res.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  test("an unknown API path is a JSON 404", async () => {
    const res = await t.client().get("/api/nothing");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: expect.any(String) });
  });
});
