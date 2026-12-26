import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { apiClient } from "../support/client.js";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(() => server?.close());

const visitor = () => apiClient(() => server.url);
const ada = { name: "Ada Lovelace", email: "ada@example.com", password: "analytical" };

describe("sign up", () => {
  test("answers with the User and logs them in", async () => {
    const client = visitor();

    const signup = await client.post("/api/signup", ada);

    expect(signup.status).toBe(201);
    expect(signup.body).toEqual({ id: expect.any(Number), name: "Ada Lovelace", email: "ada@example.com" });
    const me = await client.get("/api/me");
    expect(me.status).toBe(200);
    expect(me.body).toEqual(signup.body);
  });
});

describe("sign up is refused", () => {
  test("with 409 for an email already in use, ignoring case", async () => {
    await visitor().post("/api/signup", { ...ada, email: "grace@example.com" });

    const again = await visitor().post("/api/signup", { ...ada, email: "Grace@Example.COM" });

    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: "That email is already in use" });
  });

  test.each([
    ["a blank name", { name: "   " }, "Enter your name"],
    ["a missing name", { name: undefined }, "Enter your name"],
    ["a blank email", { email: " " }, "Enter a valid email address"],
    ["an email without @", { email: "ada.example.com" }, "Enter a valid email address"],
    ["an over-long email", { email: `${randomBytes(3000).toString("hex")}@example.com` }, "Enter a valid email address"],
    ["a name holding a NUL character", { name: "Ada\u0000" }, "Enter your name"],
    ["a 7-character password", { password: "1234567" }, "The password needs at least 8 characters"],
    ["a password that is not text", { password: 123456789 }, "The password needs at least 8 characters"],
  ])("with 400 for %s", async (_case, change, error) => {
    const response = await visitor().post("/api/signup", { ...ada, email: "new@example.com", ...change });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error });
  });

  test.each([
    ["no body", undefined],
    ["a body that is not JSON", "{nope"],
  ])("with 400 and an error message for %s", async (_case, body) => {
    const response = await visitor().post("/api/signup", body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: expect.any(String) });
  });
});

test("a password of exactly 8 characters is accepted", async () => {
  const response = await visitor().post("/api/signup", { ...ada, email: "eight@example.com", password: "12345678" });

  expect(response.status).toBe(201);
});

describe("log in and log out", () => {
  const account = { ...ada, email: "Katherine@example.com" };
  beforeAll(async () => {
    await visitor().post("/api/signup", account);
  });

  test("logs in with the email capitalised any way", async () => {
    const client = visitor();

    const login = await client.post("/api/login", { email: "KATHERINE@EXAMPLE.COM", password: account.password });

    expect(login.status).toBe(200);
    expect(login.body).toEqual({ id: expect.any(Number), name: account.name, email: account.email });
    expect((await client.get("/api/me")).body).toEqual(login.body);
  });

  test.each([
    ["a wrong password", { email: account.email, password: "analytical!" }],
    ["an unknown email", { email: "nobody@example.com", password: account.password }],
  ])("answers 401 for %s", async (_case, body) => {
    const response = await visitor().post("/api/login", body);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Wrong email or password" });
    expect(response.setCookie).toBeNull();
  });

  test.each([
    ["no email", { password: account.password }],
    ["no password", { email: account.email }],
  ])("answers 400 for %s", async (_case, body) => {
    const response = await visitor().post("/api/login", body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Enter your email and password" });
  });

  test("keeps the session in an HTTP-only cookie for 30 days", async () => {
    const login = await visitor().post("/api/login", account);

    expect(login.setCookie).toMatch(/; HttpOnly/);
    expect(login.setCookie).toMatch(/; Max-Age=2592000;/);
    expect(login.setCookie).toMatch(/; SameSite=Lax/);
  });

  test("logging out ends the session on the server, even for a kept cookie", async () => {
    const client = visitor();
    await client.post("/api/login", account);
    const kept = client.cookie;

    const logout = await client.post("/api/logout");

    expect(logout.status).toBe(204);
    client.cookie = kept;
    const me = await client.get("/api/me");
    expect(me.status).toBe(401);
    expect(me.body).toEqual({ error: "You are not logged in" });
  });

  test("logging out leaves the User's other sessions alone", async () => {
    const laptop = visitor();
    const phone = visitor();
    await laptop.post("/api/login", account);
    await phone.post("/api/login", account);

    await laptop.post("/api/logout");

    expect((await phone.get("/api/me")).status).toBe(200);
  });
});

test("GET /api/me answers 401 to a visitor", async () => {
  expect((await visitor().get("/api/me")).status).toBe(401);
});

test("an unknown API address answers 404 with an error message", async () => {
  const response = await visitor().get("/api/nothing");

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: "Not found" });
});

test("a restart keeps Users and their sessions", async () => {
  const client = visitor();
  const account = { ...ada, email: "dorothy@example.com" };
  await client.post("/api/signup", account);

  await server.restart();

  expect((await client.get("/api/me")).status).toBe(200);
  expect((await visitor().post("/api/login", account)).status).toBe(200);
});
