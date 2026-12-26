import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { signUp, startApp, waitUntilReady } from "../support/app.js";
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

const valid = { name: "Grace", email: "grace@example.com", password: "12345678" };

describe("sign-up", () => {
  test("answers 201 with the user and logs them in", async () => {
    const client = server.client();
    const response = await client.post("/api/signup", valid);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: expect.any(Number), name: "Grace", email: "grace@example.com" });
    expect(await client.get("/api/me")).toMatchObject({ status: 200, body: response.body });
  });

  test("sets an HttpOnly, SameSite cookie, not Secure over plain HTTP", async () => {
    const response = await server.client().post("/api/signup", { ...valid, email: "cookie@example.com" });
    const cookie = response.headers.getSetCookie()[0];

    expect(cookie).toMatch(/; HttpOnly/i);
    expect(cookie).toMatch(/; SameSite=Lax/i);
    expect(cookie).not.toMatch(/; Secure/i);
  });

  test("sets a Secure cookie when the request arrived over HTTPS", async () => {
    const response = await server
      .client()
      .request("POST", "/api/signup", { ...valid, email: "tls@example.com" }, { "x-forwarded-proto": "https" });

    expect(response.headers.getSetCookie()[0]).toMatch(/; Secure/i);
  });

  test("answers 409 for a used email, whatever its case", async () => {
    await server.client().post("/api/signup", { ...valid, email: "taken@example.com" });
    const response = await server.client().post("/api/signup", { ...valid, email: "Taken@Example.COM" });

    expect(response).toMatchObject({ status: 409, body: { error: "That email is already in use" } });
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  test("lets only one of two sign-ups with the same email through at the same time", async () => {
    const body = { ...valid, email: "race@example.com" };
    const responses = await Promise.all([
      server.client().post("/api/signup", body),
      server.client().post("/api/signup", body),
    ]);

    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  test.each([
    ["no name", { name: undefined }, "name is required"],
    ["a blank name", { name: "  " }, "name is required"],
    ["no email", { email: undefined }, "email is required"],
    ["no password", { password: undefined }, "password is required"],
    ["a 7-character password", { password: "1234567" }, "password must have at least 8 characters"],
    ["a number as name", { name: 5 }, "name must be text"],
    ["a NUL character in the name", { name: "a\u0000b" }, "The request has a value that cannot be stored"],
  ])("answers 400 with an error for %s", async (_case, change, error) => {
    const response = await server.client().post("/api/signup", { ...valid, email: "bad@example.com", ...change });

    expect(response).toMatchObject({ status: 400, body: { error } });
  });

  test("answers 400 with an error for a body that is not JSON", async () => {
    const response = await server.client().post("/api/signup", "{nope");

    expect(response).toMatchObject({ status: 400, body: { error: expect.any(String) } });
  });

  test("refuses a form post, which another site could send", async () => {
    const response = await server
      .client()
      .request("POST", "/api/signup", "name=x", { "content-type": "text/plain" });

    expect(response).toMatchObject({ status: 415, body: { error: expect.any(String) } });
  });
});

describe("limits", () => {
  const address = (length: number) => `${"a".repeat(length - "@example.com".length)}@example.com`;

  test("takes an email of 320 characters and refuses one of 321", async () => {
    expect((await server.client().post("/api/signup", { ...valid, email: address(320) })).status).toBe(201);
    expect(await server.client().post("/api/signup", { ...valid, email: address(321) })).toMatchObject({
      status: 400,
      body: { error: "email is too long" },
    });
  });

  test("takes a body just under 1 MiB and refuses one over it", async () => {
    const signUpWith = (length: number) =>
      server.client().post("/api/signup", { ...valid, email: `big${length}@example.com`, name: "n".repeat(length) });

    expect((await signUpWith(1_048_000)).status).toBe(201);
    expect(await signUpWith(1_048_576)).toMatchObject({ status: 413, body: { error: expect.any(String) } });
  });
});

describe("every answer", () => {
  test("carries security headers", async () => {
    const { headers } = await server.client().get("/api/me");

    expect(headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(headers.get("content-security-policy")).not.toContain("upgrade-insecure-requests");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe("no-referrer");
    expect(headers.get("cache-control")).toBe("no-store");
  });

  test("is JSON with an error for an unknown API path", async () => {
    expect(await server.client().get("/api/nothing")).toMatchObject({ status: 404, body: { error: "Not found" } });
  });
});

describe("GET /api/me", () => {
  test("answers 401 without a session or with a made-up one", async () => {
    expect(await server.client().get("/api/me")).toMatchObject({ status: 401, body: { error: "Not logged in" } });
    const forged = await server.client().request("GET", "/api/me", undefined, { cookie: "session=abc" });
    expect(forged.status).toBe(401);
  });

  test("answers 200 with the logged-in user", async () => {
    const client = server.client();
    const user = await signUp(client);

    expect(await client.get("/api/me")).toMatchObject({ status: 200, body: user });
  });
});
