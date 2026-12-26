import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testServer } from "./support.js";

const DAY = 24 * 60 * 60 * 1000;
let time = Date.parse("2027-01-10T12:00:00Z");
let server: Awaited<ReturnType<typeof testServer>>;

const grace = { name: "Grace", email: "Grace@Example.com", password: "correct horse" };
let graceUser: unknown;

beforeAll(async () => {
  server = await testServer({ now: () => new Date(time) });
  graceUser = (await server.client().post("/api/signup", grace)).body;
});
afterAll(() => server.close());

const credentials = { email: grace.email, password: grace.password };
async function loggedIn() {
  const browser = server.client();
  await browser.post("/api/login", credentials);
  return browser;
}

describe("logging in", () => {
  it("answers 200 with the User, whatever case the email is typed in", async () => {
    const browser = server.client();
    const login = await browser.post("/api/login", { email: "gRACE@example.COM", password: grace.password });
    expect(login.status).toBe(200);
    expect(login.body).toEqual(graceUser);
    expect((await browser.get("/api/me")).body).toEqual(graceUser);
  });

  it.each([
    ["a wrong password", { email: grace.email, password: "wrong horse" }],
    ["an unknown email", { email: "nobody@example.com", password: grace.password }],
    ["a password that only differs in case", { email: grace.email, password: "Correct horse" }],
    ["nothing", {}],
    ["values that aren't text", { email: 1, password: ["x"] }],
    ["a null character", { email: "a\u0000@example.com", password: grace.password }],
  ])("answers 401 for %s", async (_case, body) => {
    const answer = await server.client().post("/api/login", body);
    expect(answer.status).toBe(401);
    expect(answer.body).toEqual({ error: "Wrong email or password" });
    expect(answer.setCookie).toBe("");
  });
});

describe("sessions", () => {
  it("answers 401 without a session or with a made-up one", async () => {
    const browser = server.client();
    expect(await browser.get("/api/me")).toMatchObject({ status: 401, body: { error: "You are not logged in" } });
    browser.cookie = "session=made-up";
    expect((await browser.get("/api/me")).status).toBe(401);
    expect((await browser.post("/api/logout")).status).toBe(401);
  });

  it("is deleted on logout, so a copy of the cookie is useless", async () => {
    const browser = await loggedIn();
    const elsewhere = await loggedIn();
    const copy = browser.cookie;

    const logout = await browser.post("/api/logout");
    expect(logout.status).toBe(204);
    expect(logout.setCookie).toMatch(/^session=;.*Expires=Thu, 01 Jan 1970/);

    browser.cookie = copy;
    expect((await browser.get("/api/me")).status).toBe(401);
    expect((await elsewhere.get("/api/me")).status).toBe(200);
  });

  it("lasts 30 days", async () => {
    const browser = await loggedIn();
    time += 30 * DAY - 1000;
    expect((await browser.get("/api/me")).status).toBe(200);
    time += 1000;
    expect((await browser.get("/api/me")).status).toBe(401);
  });
});

describe("the session cookie", () => {
  const login = (headers?: Record<string, string>) =>
    server.client().request("POST", "/api/login", credentials, headers);

  it("is HttpOnly and SameSite=Lax, and not Secure over plain HTTP", async () => {
    const { setCookie } = await login();
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Max-Age=2592000");
    expect(setCookie).not.toContain("Secure");
  });

  it("is also Secure when a proxy says the request arrived over HTTPS", async () => {
    const { setCookie } = await login({ "x-forwarded-proto": "https" });
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Secure");
  });

  // Each proxy in a chain appends its own hop; the first entry is how the browser arrived.
  it("is Secure when HTTPS ends at the first of several proxies", async () => {
    const { setCookie } = await login({ "x-forwarded-proto": "https, http" });
    expect(setCookie).toContain("Secure");
  });
});
