import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createLoginPause } from "../../src/server/accounts/pause.js";
import { logIn, signUp, startApp, waitUntilReady } from "../support/app.js";
import { createDatabase } from "../support/database.js";

const minute = 60_000;
let database: Awaited<ReturnType<typeof createDatabase>>;
const servers: Awaited<ReturnType<typeof startApp>>[] = [];
/** The pause's clock, which the tests move. */
let time = 0;

beforeAll(async () => {
  database = await createDatabase();
});

afterAll(async () => {
  await Promise.all(servers.map((server) => server.close()));
  await database.drop();
});

async function start(options: { loginAttempts?: number; trustProxy?: boolean } = {}) {
  const server = await startApp({ databaseUrl: database.url, now: () => time, ...options });
  servers.push(server);
  await waitUntilReady(server.client());
  return server;
}

type Server = Awaited<ReturnType<typeof startApp>>;

const newEmail = async (server: Server) => (await signUp(server.client())).email;
/** The statuses of `count` wrong passwords, one after another. */
async function fail(server: Server, email: string, count: number, headers: Record<string, string> = {}) {
  const statuses = [];
  for (let i = 0; i < count; i++) statuses.push((await logIn(server.client(), email, "wrong", headers)).status);
  return statuses;
}

const paused = (minutes: string) => ({
  status: 429,
  body: { error: `Too many wrong passwords. Try again in ${minutes}.` },
});

describe("the login pause", () => {
  test("the 10th wrong password is still checked, and then even the right one gets 429", async () => {
    const server = await start();
    const email = await newEmail(server);

    expect(await fail(server, email, 9)).toEqual(Array(9).fill(401));
    // Nine wrong passwords do not yet pause.
    expect((await logIn(server.client(), email)).status).toBe(200);
    expect(await fail(server, email, 1)).toEqual([401]);

    expect(await fail(server, email, 1)).toEqual([429]);
    const right = await logIn(server.client(), email);
    expect(right).toMatchObject(paused("15 minutes"));
    expect(right.headers.getSetCookie()).toEqual([]);
  });

  test("lasts 15 minutes, and attempts made during it do not lengthen it", async () => {
    const server = await start();
    const email = await newEmail(server);
    await fail(server, email, 10);

    time += 14 * minute + 59_000;
    expect(await logIn(server.client(), email)).toMatchObject(paused("1 minute"));
    expect(await fail(server, email, 1)).toEqual([429]);
    time += 1_000;

    expect((await logIn(server.client(), email)).status).toBe(200);
  });

  test("counts only the wrong passwords of the last 15 minutes", async () => {
    const server = await start();
    const email = await newEmail(server);

    await fail(server, email, 1);
    time += 1 * minute;
    await fail(server, email, 8);
    time += 14 * minute;
    // The first is 15 minutes old: with this one there are 9.
    expect(await fail(server, email, 1)).toEqual([401]);
    expect(await fail(server, email, 2)).toEqual([401, 429]);
  });

  test("is for one email, whatever its spelling, and hits unknown ones alike", async () => {
    const server = await start({ loginAttempts: 2 });
    const [email, other] = [await newEmail(server), await newEmail(server)];

    await fail(server, email, 1);
    await fail(server, ` ${email.toUpperCase()}`, 1);
    expect((await logIn(server.client(), email)).status).toBe(429);
    expect((await logIn(server.client(), other)).status).toBe(200);

    expect(await fail(server, "nobody@example.com", 3)).toEqual([401, 401, 429]);
  });

  test("lets no more than the limit through when attempts come at once", async () => {
    const server = await start();
    const email = await newEmail(server);

    const responses = await Promise.all(Array.from({ length: 30 }, () => logIn(server.client(), email, "wrong")));

    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 401)).toHaveLength(10);
    expect(statuses.filter((s) => s === 429)).toHaveLength(20);
  });

  test("does not turn away right passwords that come at once near the limit", async () => {
    const server = await start();
    const email = await newEmail(server);
    await fail(server, email, 9);

    const responses = await Promise.all(Array.from({ length: 5 }, () => logIn(server.client(), email)));

    expect(responses.map((r) => r.status)).toEqual(Array(5).fill(200));
  });

  test("ignores the address a visitor claims, when no proxy is trusted", async () => {
    const server = await start({ loginAttempts: 2 });
    const email = await newEmail(server);

    await fail(server, email, 1, { "x-forwarded-for": "203.0.113.1" });
    await fail(server, email, 1, { "x-forwarded-for": "203.0.113.2" });

    expect(await fail(server, email, 1, { "x-forwarded-for": "203.0.113.3" })).toEqual([429]);
  });

  test("behind a trusted proxy, counts the visitor's address", async () => {
    const server = await start({ loginAttempts: 2, trustProxy: true });
    const email = await newEmail(server);
    const from = (address: string) => ({ "x-forwarded-for": address });

    expect(await fail(server, email, 3, from("203.0.113.1"))).toEqual([401, 401, 429]);
    expect((await logIn(server.client(), email, "correct horse", from("203.0.113.2"))).status).toBe(200);
    // The proxy adds the address it saw at the end. What stands before it is the visitor's own claim.
    expect(await fail(server, email, 1, from("198.51.100.7, 203.0.113.1"))).toEqual([429]);
  });
});

// Memory is not to be seen over HTTP, so this one asks the pause itself.
test("forgets the pairs whose wrong passwords are old, and keeps the others", async () => {
  let clock = 0;
  const pause = createLoginPause(1, () => clock);
  const wrong = async () => undefined;
  let finish = () => {};
  await pause("old", wrong);
  clock = 1 * minute;
  await pause("recent", wrong);
  const slow = pause("checking", () => new Promise<undefined>((resolve) => (finish = () => resolve(undefined))));

  clock = 15 * minute;
  await pause("other", async () => "right");

  // "other" is new, and a right password leaves nothing to count, until the next sweep.
  expect(pause.held()).toEqual(["recent", "checking", "other"]);
  await expect(pause("recent", wrong)).rejects.toMatchObject({ statusCode: 429 });
  finish();
  await slow;
  clock = 30 * minute;
  await pause("last", async () => "right");
  expect(pause.held()).toEqual(["last"]);
});
