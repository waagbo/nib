import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { newEmail, start, visitor, type TestServer } from "./server.js";

let server: TestServer;
beforeAll(async () => {
  server = await start();
});
afterAll(() => server.close());

describe("signing up", () => {
  it("creates the User and logs them in at once", async () => {
    const ada = visitor(server);
    const email = newEmail();

    const signup = await ada.request("POST", "/api/signup", { name: "  Ada  ", email, password: "correct horse" });

    expect(signup.status).toBe(201);
    expect(signup.body).toEqual({ id: expect.any(Number), name: "Ada", email });
    expect(await ada.request("GET", "/api/me")).toMatchObject({ status: 200, body: signup.body });
  });
});

const valid = () => ({ name: "Ada", email: newEmail(), password: "correct horse" });
const error = { error: expect.any(String) };

describe("signing up with something wrong", () => {
  it.each([
    ["no name", { name: undefined }],
    ["a blank name", { name: "   " }],
    ["a name of 101 characters", { name: "a".repeat(101) }],
    ["a name that is not text", { name: 7 }],
    ["a name with a NUL character", { name: "a\u0000b" }],
    ["no email", { email: undefined }],
    ["an email without @", { email: "ada.example.com" }],
    ["an email of 255 characters", { email: `${"a".repeat(243)}@example.com` }],
    ["no password", { password: undefined }],
    ["a password of 7 characters", { password: "1234567" }],
    ["a password of 201 characters", { password: "p".repeat(201) }],
  ])("answers 400 to %s", async (_, change) => {
    const response = await visitor(server).request("POST", "/api/signup", { ...valid(), ...change });

    expect(response).toMatchObject({ status: 400, body: error, setCookie: null });
  });

  it("accepts the longest and shortest allowed values", async () => {
    const email = `${newEmail().padStart(254, "a")}`;
    const response = await visitor(server).request("POST", "/api/signup", {
      name: ` ${"a".repeat(100)} `,
      email,
      password: "12345678",
    });

    expect(response.status).toBe(201);
    expect(email).toHaveLength(254);
  });

  it.each([
    ["no body", undefined],
    ["a body that is not JSON", "{nonsense"],
    ["a body of null", "null"],
  ])("answers 400 to %s", async (_, body) => {
    const response = await visitor(server).request("POST", "/api/signup", body);

    expect(response).toMatchObject({ status: 400, body: error });
  });

  it("does not take a body sent as plain text, which another site could submit", async () => {
    const response = await visitor(server).request("POST", "/api/signup", JSON.stringify(valid()), {
      "content-type": "text/plain",
    });

    expect(response).toMatchObject({ status: 415, body: error });
  });

  it("answers 409 when the email is in use, whatever its letter case", async () => {
    const input = valid();
    await visitor(server).request("POST", "/api/signup", input);

    const response = await visitor(server).request("POST", "/api/signup", {
      ...input,
      email: input.email.toUpperCase(),
    });

    expect(response).toMatchObject({ status: 409, body: error, setCookie: null });
  });

  it("answers 404 with an error body to an unknown API route", async () => {
    expect(await visitor(server).request("GET", "/api/nothing")).toMatchObject({ status: 404, body: error });
  });
});

async function signUp() {
  const user = visitor(server);
  const input = valid();
  const { body } = await user.request("POST", "/api/signup", input);
  return { user, input, body };
}

describe("logging in", () => {
  it("accepts the email in any letter case and starts a new login", async () => {
    const { input, body } = await signUp();
    const elsewhere = visitor(server);

    const login = await elsewhere.request("POST", "/api/login", {
      email: ` ${input.email.toUpperCase()} `,
      password: input.password,
    });

    expect(login).toMatchObject({ status: 200, body });
    expect(await elsewhere.request("GET", "/api/me")).toMatchObject({ status: 200, body });
  });

  it("answers 401 the same way to a wrong password and an unknown email", async () => {
    const { input } = await signUp();

    const wrongPassword = await visitor(server).request("POST", "/api/login", { ...input, password: "wrong horse" });
    const unknownEmail = await visitor(server).request("POST", "/api/login", { ...input, email: newEmail() });

    expect(wrongPassword).toMatchObject({ status: 401, body: error, setCookie: null });
    expect(unknownEmail).toMatchObject({ status: 401, body: wrongPassword.body });
  });

  it.each([
    ["no email", { email: undefined }],
    ["no password", { password: undefined }],
    ["a password of 201 characters", { password: "p".repeat(201) }],
  ])("answers 400 to %s", async (_, change) => {
    const response = await visitor(server).request("POST", "/api/login", { ...valid(), ...change });

    expect(response).toMatchObject({ status: 400, body: error });
  });
});

describe("a login", () => {
  it("is kept for 30 days in a cookie that scripts and other sites cannot use", async () => {
    const { setCookie } = await visitor(server).request("POST", "/api/signup", valid());

    expect(setCookie).toContain("Max-Age=2592000");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).not.toContain("Secure");
  });

  it("has a Secure cookie when served over HTTPS", async () => {
    const { setCookie } = await visitor(server).request("POST", "/api/signup", valid(), {
      "x-forwarded-proto": "https",
    });

    expect(setCookie).toContain("Secure");
  });

  it("ends on logout, even for someone who kept the cookie", async () => {
    const { user } = await signUp();
    const kept = user.cookie;

    const logout = await user.request("POST", "/api/logout");
    user.cookie = kept;

    expect(logout.status).toBe(204);
    expect(await user.request("GET", "/api/me")).toMatchObject({ status: 401, body: error });
  });

  it("is not needed to log out", async () => {
    expect((await visitor(server).request("POST", "/api/logout")).status).toBe(204);
  });

  it("is required to see who is logged in", async () => {
    const stranger = visitor(server);
    expect(await stranger.request("GET", "/api/me")).toMatchObject({ status: 401, body: error });
    stranger.cookie = "session=made-up";
    expect(await stranger.request("GET", "/api/me")).toMatchObject({ status: 401, body: error });
  });

  it("ends after 30 days", async () => {
    const { user } = await signUp();
    const day = 24 * 60 * 60 * 1000;
    const signedUpAt = Date.now();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(signedUpAt + 30 * day - 60_000);
      expect((await user.request("GET", "/api/me")).status).toBe(200);
      vi.setSystemTime(signedUpAt + 30 * day + 60_000);
      expect((await user.request("GET", "/api/me")).status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });
});
