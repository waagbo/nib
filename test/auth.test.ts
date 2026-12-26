import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testServer } from "./support.js";

let server: Awaited<ReturnType<typeof testServer>>;
beforeAll(async () => {
  server = await testServer();
});
afterAll(() => server.close());

const ada = { name: "Ada", email: "Ada@Example.com", password: "correct horse" };

describe("signing up", () => {
  it("creates a User and logs them in", async () => {
    const browser = server.client();
    const signup = await browser.post("/api/signup", ada);
    expect(signup.status).toBe(201);
    expect(signup.body).toEqual({ id: expect.any(Number), name: "Ada", email: "Ada@Example.com" });

    const me = await browser.get("/api/me");
    expect(me.status).toBe(200);
    expect(me.body).toEqual(signup.body);
  });
});

const newUser = (changes: object) => ({ name: "Grace", email: "grace@example.com", password: "12345678", ...changes });

describe("sign up refusals", () => {
  it("answers 409 for a taken email in any letter case", async () => {
    await server.client().post("/api/signup", newUser({ email: "taken@example.com" }));
    const again = await server.client().post("/api/signup", newUser({ email: "TAKEN@Example.COM" }));
    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: "That email is already taken. Log in instead." });
    expect(again.setCookie).toBe("");
  });

  it("gives one of two simultaneous sign ups with the same email a 409", async () => {
    const signup = () => server.client().post("/api/signup", newUser({ email: "race@example.com" }));
    const answers = await Promise.all([signup(), signup()]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409]);
  });

  it.each([
    ["a password of 7 characters", { password: "1234567" }, "Password must be at least 8 characters"],
    ["a password of 7 emoji", { password: "🔑".repeat(7) }, "Password must be at least 8 characters"],
    ["no password", { password: undefined }, "Password must be at least 8 characters"],
    ["a name of only spaces", { name: "   " }, "Name can't be blank"],
    ["a name of 201 characters", { name: "a".repeat(201) }, "Name can be at most 200 characters"],
    ["a name that isn't text", { name: 5 }, "Name can't be blank"],
    ["a name with a null character", { name: "a\u0000b" }, "Name contains a character that isn't allowed"],
    ["a blank email", { email: " " }, "Email can't be blank"],
    ["an email without @", { email: "grace.example.com" }, "Enter a valid email address"],
  ])("answers 400 for %s", async (_case, changes, error) => {
    const answer = await server.client().post("/api/signup", newUser({ email: "refused@example.com", ...changes }));
    expect(answer.status).toBe(400);
    expect(answer.body).toEqual({ error });
  });

  it("accepts a password of 8 characters and a name of 200", async () => {
    const answer = await server.client().post("/api/signup", newUser({ email: "edge@example.com", name: "a".repeat(200) }));
    expect(answer.status).toBe(201);
  });
});

describe("error bodies", () => {
  it.each([
    ["a body that isn't JSON", "POST", "/api/signup", "{nope", 400],
    ["a body that isn't an object", "POST", "/api/signup", "null", 400],
    ["a malformed URL", "GET", "/%", undefined, 400],
    ["an unknown path", "GET", "/api/nothing", undefined, 404],
  ])("are { error } for %s", async (_case, method, path, body, status) => {
    const answer = await server.client().request(method, path, body);
    expect(answer.status).toBe(status);
    expect(answer.body).toEqual({ error: expect.any(String) });
    expect(answer.body.error).not.toBe("Bad Request");
  });
});
