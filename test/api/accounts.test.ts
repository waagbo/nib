import { expect, test } from "vitest";
import { signedUp, startApp, uniqueEmail, visitor } from "./client.js";

const app = await startApp();

test("signing up logs you in", async () => {
  const me = visitor(app);
  const email = uniqueEmail();

  const signup = await me.post("/api/signup", { name: "Ada", email, password: "correct horse" });

  expect(signup.status).toBe(201);
  expect(signup.body).toEqual({ id: expect.any(Number), name: "Ada", email });
  expect((await me.get("/api/me")).body).toEqual(signup.body);
});

test("without a login, you are refused", async () => {
  const res = await visitor(app).get("/api/me");

  expect(res.status).toBe(401);
  expect(res.body).toEqual({ error: expect.any(String) });
});

test("logging out really ends the session", async () => {
  const me = await signedUp(app);
  const old = (await me.post("/api/login", { email: me.user.email, password: "correct horse" })).res.cookies[0].value;

  expect((await me.post("/api/logout")).status).toBe(204);
  const replay = await app.inject({ url: "/api/me", headers: { cookie: `session=${old}` } });

  expect((await me.get("/api/me")).status).toBe(401);
  expect(replay.statusCode).toBe(401);
});

test("you can log in again, whatever the capital letters of your email", async () => {
  const email = uniqueEmail();
  await visitor(app).post("/api/signup", { name: "Ada", email: email.toUpperCase(), password: "correct horse" });
  const later = visitor(app);

  const login = await later.post("/api/login", { email: `  ${email}  `, password: "correct horse" });

  expect(login.status).toBe(200);
  expect(login.body).toEqual({ id: expect.any(Number), name: "Ada", email });
  expect((await later.get("/api/me")).status).toBe(200);
});

test("a wrong password and an unknown email are refused alike", async () => {
  const me = await signedUp(app);

  const wrong = await visitor(app).post("/api/login", { email: me.user.email, password: "wrong horse" });
  const unknown = await visitor(app).post("/api/login", { email: uniqueEmail(), password: "correct horse" });

  expect(wrong.status).toBe(401);
  expect(unknown).toMatchObject({ status: 401, body: wrong.body });
});

test("an email belongs to one account", async () => {
  const me = await signedUp(app);

  const again = await visitor(app).post("/api/signup", {
    name: "Imposter",
    email: me.user.email.toUpperCase(),
    password: "correct horse",
  });

  expect(again).toMatchObject({ status: 409, body: { error: "There is already an account for this email" } });
});

test.each([
  ["a password of 7 characters", { password: "1234567" }],
  ["no name", { name: "   " }],
  ["a name of 101 characters", { name: "a".repeat(101) }],
  ["an email without @", { email: "ada.example.com" }],
  ["a name that is not text", { name: 7 }],
  ["a NUL character in the name", { name: "a\u0000b" }],
])("signing up with %s is refused", async (_, change) => {
  const body = { name: "Ada", email: uniqueEmail(), password: "correct horse", ...change };

  expect((await visitor(app).post("/api/signup", body)).status).toBe(400);
});

test("a password of 8 characters and a name of 100 are enough", async () => {
  const body = { name: "😀".repeat(100), email: uniqueEmail(), password: "12345678" };

  expect((await visitor(app).post("/api/signup", body)).status).toBe(201);
});

test("the session cookie is HttpOnly and SameSite=Lax, lasts 30 days, and is Secure over HTTPS", async () => {
  const signup = (headers: Record<string, string>) =>
    app.inject({
      method: "POST",
      url: "/api/signup",
      headers,
      payload: { name: "Ada", email: uniqueEmail(), password: "correct horse" },
    });

  const plain = (await signup({})).cookies[0];
  const https = (await signup({ "x-forwarded-proto": "https" })).cookies[0];

  expect(plain).toMatchObject({ name: "session", httpOnly: true, sameSite: "Lax", maxAge: 2_592_000, path: "/" });
  expect(plain.secure).toBeUndefined();
  expect(https.secure).toBe(true);
});

test.each(["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x"])(
  "a %s body is refused",
  async (type) => {
    const res = await app.inject({
      method: "POST",
      url: "/api/login",
      headers: { "content-type": type },
      payload: "email=a@b.c",
    });

    expect(res.statusCode).toBe(415);
    expect(res.json()).toEqual({ error: expect.any(String) });
  },
);

test("an unknown API address answers 404 in the usual form", async () => {
  const res = await visitor(app).get("/api/nothing");

  expect(res).toMatchObject({ status: 404, body: { error: expect.any(String) } });
});
