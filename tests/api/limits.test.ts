import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { testDatabaseUrl } from '../database.js';
import { newAddress, newEmail, signedUp, startApp, statuses, times, visitor, type Visitor } from './helpers.js';
import { databaseProxy } from './proxy.js';

let app: Awaited<ReturnType<typeof startApp>>;
let direct: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
  direct = await startApp(undefined, { trustProxy: false });
});
afterAll(async () => {
  await app.close();
  await direct.close();
});
afterEach(() => void vi.useRealTimers());

const PASSWORD = 'correct horse';
const signUp = (who: Visitor, email = newEmail(), extra?: Record<string, string>) =>
  who.send('POST', '/api/signup', { name: 'Ada', email, password: PASSWORD }, extra);
const logIn = (who: Visitor, email: string, password = 'wrong one', extra?: Record<string, string>) =>
  who.send('POST', '/api/login', { email, password }, extra);
const count = (list: number[], status: number) => list.filter((each) => each === status).length;

const MINUTE = 60_000;
/** Stops the clock that the rate limits are counted by, which `vi.advanceTimersByTime` then moves. */
const stopClock = () => vi.useFakeTimers({ toFake: ['performance'] });

describe('behind the proxy (TRUST_PROXY)', () => {
  it('marks the cookie Secure when the request came over HTTPS, and only then', async () => {
    const https = await signUp(visitor(app.url), newEmail(), { 'x-forwarded-proto': 'https' });
    expect(https.setCookie).toMatch(/; Secure/);
    const http = await signUp(visitor(app.url), newEmail(), { 'x-forwarded-proto': 'http' });
    expect(http.setCookie).not.toMatch(/Secure/i);
    // The proxy appends to what the visitor sent, so only the last entry is its own.
    const forged = await signUp(visitor(app.url), newEmail(), { 'x-forwarded-proto': 'https, http' });
    expect(forged.setCookie).not.toMatch(/Secure/i);
  });

  it('ignores a forged protocol without TRUST_PROXY', async () => {
    const answer = await signUp(visitor(direct.url), newEmail(), { 'x-forwarded-proto': 'https' });
    expect(answer.status).toBe(201);
    expect(answer.setCookie).not.toMatch(/Secure/i);
  });
});

describe('the limit on failed logins', () => {
  const signedUpEmail = async () => (await signedUp(app.url)).email;
  const fail = async (who: Visitor, email: string, howOften: number) => {
    for (let i = 0; i < howOften; i++) expect((await logIn(who, email)).status).toBe(401);
  };

  it('allows 10 in 15 minutes, then refuses even the right password, and says when to come back', async () => {
    const email = await signedUpEmail();
    const who = visitor(app.url);
    stopClock();
    await fail(who, email, 10);
    const refused = await logIn(who, email, PASSWORD);
    expect(refused).toMatchObject({ status: 429, body: { error: 'Too many failed logins for this email. Try again in 15 minutes.' } });
    expect(refused.headers.get('retry-after')).toBe('900');
    expect(refused.setCookie).toBeNull();

    vi.advanceTimersByTime(15 * MINUTE - 1);
    expect((await logIn(who, email, PASSWORD)).status).toBe(429);
    vi.advanceTimersByTime(1);
    expect((await logIn(who, email, PASSWORD)).status).toBe(200);
  });

  it('counts the failures of any 15 minutes, not of fixed quarters', async () => {
    const email = await signedUpEmail();
    const who = visitor(app.url);
    stopClock();
    await fail(who, email, 1);
    vi.advanceTimersByTime(10 * MINUTE);
    await fail(who, email, 9);
    vi.advanceTimersByTime(5 * MINUTE);
    await fail(who, email, 1);
    expect((await logIn(who, email)).status).toBe(429);
  });

  it('counts an email that nobody has signed up with in the same way', async () => {
    const who = visitor(app.url);
    const email = newEmail();
    await fail(who, email, 10);
    expect((await logIn(who, email)).status).toBe(429);
  });

  it('counts each email and each address apart, and no login that succeeds', async () => {
    const [email, other] = [await signedUpEmail(), await signedUpEmail()];
    const who = visitor(app.url);
    for (let i = 0; i < 12; i++) expect((await logIn(who, email, PASSWORD)).status).toBe(200);
    await fail(who, email, 10);
    expect((await logIn(who, email)).status).toBe(429);
    expect((await logIn(who, other)).status).toBe(401);
    expect((await logIn(visitor(app.url), email, PASSWORD)).status).toBe(200);
  });

  it('gives no more with another spelling of the email', async () => {
    const local = `ida-${newAddress().replaceAll('.', '-')}-${Date.now()}`;
    const email = `${local}@example.test`;
    expect((await signUp(visitor(app.url), email)).status).toBe(201);
    // The database takes both of these for the same user; `toLowerCase` does not, for the second.
    const spellings = [email.toUpperCase(), email.replace('i', 'İ'), `  ${email} `];
    for (const spelling of spellings) expect((await logIn(visitor(app.url), spelling, PASSWORD)).status).toBe(200);
    const who = visitor(app.url);
    for (let i = 0; i < 10; i++) expect((await logIn(who, spellings[i % 3]!)).status).toBe(401);
    for (const spelling of [email, ...spellings]) expect((await logIn(who, spelling, PASSWORD)).status).toBe(429);
  });

  it('takes back every login that succeeds, also while others are under way', async () => {
    const email = await signedUpEmail();
    const who = visitor(app.url);
    expect(await statuses(times(10, () => logIn(who, email, PASSWORD)))).toEqual(times(10, () => 200));
    await fail(who, email, 10);
    expect((await logIn(who, email)).status).toBe(429);
  });

  it('takes back a login that the database did not answer', async () => {
    const email = await signedUpEmail();
    const proxy = await databaseProxy(testDatabaseUrl);
    const behindProxy = await startApp(proxy.url);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const who = visitor(behindProxy.url);
      for (let i = 0; i < 12; i++) {
        // Lost after the login has been counted, when the user is looked up.
        proxy.cutBefore('password_hash FROM users');
        expect((await logIn(who, email)).status).toBe(503);
        expect(proxy.waitingToCut).toBe(false);
      }
      await fail(who, email, 10);
      expect((await logIn(who, email)).status).toBe(429);
    } finally {
      log.mockRestore();
      await behindProxy.close();
      await proxy.close();
    }
  });

  it('holds when the guesses arrive at once', async () => {
    const email = await signedUpEmail();
    const who = visitor(app.url);
    const answers = await statuses(times(40, () => logIn(who, email)));
    expect(count(answers, 401)).toBe(10);
    expect(count(answers, 429)).toBe(30);
  });
});

describe('the limit on login attempts', () => {
  it('allows 100 in 15 minutes from one address, whatever becomes of them', async () => {
    const email = (await signedUp(app.url)).email;
    const who = visitor(app.url);
    stopClock();
    // Sent at once, so that the limit is also seen to hold under parallel requests.
    const first = await statuses(times(99, (i) => logIn(who, i % 2 ? newEmail() : email, i % 4 ? 'wrong one' : PASSWORD)));
    expect(count(first, 429)).toBeGreaterThan(0); // the failed logins of that one email
    expect((await logIn(who, newEmail())).status).toBe(401);
    const refused = await logIn(who, newEmail());
    expect(refused).toMatchObject({ status: 429, body: { error: 'Too many login attempts. Try again in 15 minutes.' } });
    expect((await logIn(visitor(app.url), email, PASSWORD)).status).toBe(200);
    vi.advanceTimersByTime(15 * MINUTE - 1);
    expect((await logIn(who, newEmail())).status).toBe(429);
    vi.advanceTimersByTime(1);
    expect((await logIn(who, email, PASSWORD)).status).toBe(200);
  });

  it('counts nothing for a body that is refused', async () => {
    const who = visitor(app.url);
    await Promise.all(times(120, () => who.send('POST', '/api/login', { email: 'no address', password: 'x' })));
    expect((await logIn(who, newEmail())).status).toBe(401);
  });
});

describe('the limit on sign-ups', () => {
  it('allows 10 an hour from one address, also sent at once', async () => {
    const who = visitor(app.url);
    stopClock();
    const answers = await statuses(times(25, () => signUp(who)));
    expect(count(answers, 201)).toBe(10);
    expect(count(answers, 429)).toBe(15);
    const refused = await signUp(who);
    expect(refused.body).toEqual({ error: 'Too many sign-ups from your address. Try again in 60 minutes.' });
    vi.advanceTimersByTime(60 * MINUTE - 1);
    expect((await signUp(who)).status).toBe(429);
    vi.advanceTimersByTime(1);
    expect((await signUp(who)).status).toBe(201);
  });

  it('counts a taken email, which would otherwise tell who has signed up without end', async () => {
    const taken = (await signedUp(app.url)).email;
    const who = visitor(app.url);
    for (let i = 0; i < 10; i++) expect((await signUp(who, taken)).status).toBe(409);
    expect((await signUp(who, taken)).status).toBe(429);
  });
});

describe('the limit on member additions', () => {
  it('allows 30 an hour from one address, whoever asks and whatever becomes of them', async () => {
    const [ada, grace] = [await signedUp(app.url), await signedUp(app.url)];
    const board = (await ada.send('POST', '/api/boards', { name: 'Work' })).body.id as number;
    const address = newAddress();
    const add = (who: Visitor, email: string, from = address) =>
      who.send('POST', `/api/boards/${board}/members`, { email }, { 'x-forwarded-for': from });
    stopClock();
    expect((await add(ada, grace.email)).status).toBe(201);
    expect((await add(ada, grace.email)).status).toBe(409);
    expect((await add(grace, grace.email)).status).toBe(403);
    expect((await add(await signedUp(app.url), grace.email)).status).toBe(404);
    const answers = await statuses(times(40, () => add(ada, newEmail())));
    expect(count(answers, 404)).toBe(26);
    expect(count(answers, 429)).toBe(14);
    expect((await add(ada, newEmail())).body).toEqual({
      error: 'Too many member additions from your address. Try again in 60 minutes.',
    });
    expect((await add(ada, newEmail(), newAddress())).status).toBe(404);
    vi.advanceTimersByTime(60 * MINUTE - 1);
    expect((await add(ada, newEmail())).status).toBe(429);
    vi.advanceTimersByTime(1);
    expect((await add(ada, newEmail())).status).toBe(404);
  });
});

describe('the address that is counted', () => {
  const tenSignUps = async (url: string, headers: (i: number) => Record<string, string>) => {
    const who = visitor(url);
    for (let i = 0; i < 10; i++) expect((await signUp(who, newEmail(), headers(i))).status).toBe(201);
    return who;
  };

  it('is the connection without TRUST_PROXY, whatever the headers claim', async () => {
    // A server of its own: all its visitors are one, and other tests have signed up too.
    const own = await startApp(undefined, { trustProxy: false });
    await tenSignUps(own.url, (i) => ({ 'x-forwarded-for': `203.0.113.${i}` }));
    const claims: Record<string, string>[] = [
      { 'x-forwarded-for': '198.51.100.1' },
      { forwarded: 'for=198.51.100.2' },
      { 'x-real-ip': '198.51.100.3' },
    ];
    for (const headers of claims) {
      expect((await signUp(visitor(own.url), newEmail(), headers)).status).toBe(429);
    }
    await own.close();
  });

  it('is what the one proxy saw, not what the visitor put before it', async () => {
    const seen = newAddress();
    const who = await tenSignUps(app.url, (i) => ({ 'x-forwarded-for': `203.0.113.${i}, ${seen}` }));
    expect((await signUp(who, newEmail(), { 'x-forwarded-for': `203.0.113.99, ${seen}` })).status).toBe(429);
    expect((await signUp(who, newEmail(), { 'x-forwarded-for': `::ffff:${seen}` })).status).toBe(429);
    expect((await signUp(who, newEmail(), { 'x-forwarded-for': `${seen}, ${newAddress()}` })).status).toBe(201);
  });

  it('is the connection when the proxy passes on something that is no address', async () => {
    await tenSignUps(app.url, (i) => ({ 'x-forwarded-for': `made-up-${i}`.padEnd(8000, 'x') }));
    expect((await signUp(visitor(app.url), newEmail(), { 'x-forwarded-for': 'something else' })).status).toBe(429);
  });

  it('is the whole /64 of an IPv6 address, however it is written', async () => {
    const who = await tenSignUps(app.url, (i) => ({ 'x-forwarded-for': `2001:db8:1:2::${i + 1}` }));
    for (const spelling of ['2001:db8:1:2:ffff:ffff:ffff:ffff', '2001:0DB8:0001:0002:0000:0000:0000:0001']) {
      expect((await signUp(who, newEmail(), { 'x-forwarded-for': spelling })).status).toBe(429);
    }
    expect((await signUp(who, newEmail(), { 'x-forwarded-for': '2001:db8:1:3::1' })).status).toBe(201);
  });
});

describe('another way to the same route', () => {
  it('counts an address that spells the path differently, and serves no other spelling of it', async () => {
    const who = visitor(app.url);
    for (let i = 0; i < 10; i++) expect((await signUp(who)).status).toBe(201);
    const body = { name: 'Ada', email: newEmail(), password: PASSWORD };
    for (const path of ['/api/signup', '/api/%73ignup', '/api/signup?x=1']) {
      expect((await who.send('POST', path, body)).status).toBe(429);
    }
    for (const path of ['/API/signup', '/api/Signup', '/api/signup/', '//api/signup', '/api//signup']) {
      expect([401, 404]).toContain((await who.send('POST', path, body)).status);
    }
  });
});
