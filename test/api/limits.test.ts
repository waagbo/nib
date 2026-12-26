import { afterEach, expect, test, vi } from "vitest";
import { signedUp, startApp, uniqueEmail, visitor } from "./client.js";

const app = await startApp();
const MINUTE = 60_000;

afterEach(() => {
  vi.useRealTimers();
});

const fail = (email: string, address: string) =>
  visitor(app, address).post("/api/login", { email, password: "wrong horse" });

const succeed = (email: string, address: string) =>
  visitor(app, address).post("/api/login", { email, password: "correct horse" });

test("after 10 failed logins, even the right password is refused from that address", async () => {
  const { user } = await signedUp(app);
  for (let i = 0; i < 10; i++) expect((await fail(user.email, "10.0.0.1")).status).toBe(401);

  expect((await succeed(user.email.toUpperCase(), "10.0.0.1")).status).toBe(429);
  expect((await succeed(user.email, "10.0.0.2")).status).toBe(200);
  expect((await fail(uniqueEmail(), "10.0.0.1")).status).toBe(401);
});

test("the refusal ends 15 minutes after the failures", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const { user } = await signedUp(app);
  for (let i = 0; i < 10; i++) await fail(user.email, "10.0.0.3");

  vi.advanceTimersByTime(14 * MINUTE);
  expect((await succeed(user.email, "10.0.0.3")).status).toBe(429);
  vi.advanceTimersByTime(2 * MINUTE);
  expect((await succeed(user.email, "10.0.0.3")).status).toBe(200);
});

test("guesses sent all at once are limited too", async () => {
  const email = uniqueEmail();

  const answers = await Promise.all(Array.from({ length: 30 }, () => fail(email, "10.0.0.4")));

  expect(answers.filter((a) => a.status === 401)).toHaveLength(10);
  expect(answers.filter((a) => a.status === 429)).toHaveLength(20);
});

test("successful logins do not count", async () => {
  const { user } = await signedUp(app);
  for (let i = 0; i < 12; i++) expect((await succeed(user.email, "10.0.0.5")).status).toBe(200);
});

test("sign-ups from one address are limited", async () => {
  const limited = await startApp({ signupLimit: 3 });
  const signup = (address: string) =>
    visitor(limited, address).post("/api/signup", { name: "Ada", email: uniqueEmail(), password: "correct horse" });
  for (let i = 0; i < 3; i++) expect((await signup("10.0.1.1")).status).toBe(201);

  expect((await signup("10.0.1.1")).status).toBe(429);
  expect((await signup("10.0.1.2")).status).toBe(201);
});

test("behind a trusted proxy, the limits count the address the proxy reports", async () => {
  const proxied = await startApp({ signupLimit: 1, trustProxy: 1 });
  const signup = (forwarded: string) =>
    proxied.inject({
      method: "POST",
      url: "/api/signup",
      headers: { "x-forwarded-for": forwarded },
      payload: { name: "Ada", email: uniqueEmail(), password: "correct horse" },
    });

  expect((await signup("203.0.113.1")).statusCode).toBe(201);
  expect((await signup("203.0.113.2")).statusCode).toBe(201);
  // What the client claims comes before what the proxy adds, and is not believed.
  expect((await signup("198.51.100.9, 203.0.113.1")).statusCode).toBe(429);
});

test("without a trusted proxy, a claimed address is not believed", async () => {
  const direct = await startApp({ signupLimit: 1 });
  const signup = (forwarded: string) =>
    direct.inject({
      method: "POST",
      url: "/api/signup",
      headers: { "x-forwarded-for": forwarded },
      payload: { name: "Ada", email: uniqueEmail(), password: "correct horse" },
    });
  await signup("203.0.113.1");

  expect((await signup("203.0.113.2")).statusCode).toBe(429);
});

test("a login lasts 30 days", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const me = await signedUp(app);
  const DAY = 24 * 60 * MINUTE;

  vi.advanceTimersByTime(29 * DAY);
  expect((await me.get("/api/me")).status).toBe(200);
  vi.advanceTimersByTime(2 * DAY);
  expect((await me.get("/api/me")).status).toBe(401);
});
