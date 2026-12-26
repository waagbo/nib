import { describe, expect, test } from 'vitest';
import { useApp } from './harness.js';

const MINUTE = 60 * 1000;
const password = 'correct horse';

/** A server with its own clock and counters, with the limits that are used when none are set. */
function useLimited(options: Parameters<typeof useApp>[0] = {}) {
  const clock = { time: Date.parse('2027-01-01T12:00:00Z') };
  const app = useApp({ now: () => new Date(clock.time), rateLimits: {}, ...options });
  return {
    clock,
    signUp: (email: string, from = {}) =>
      app.request('POST', '/api/signup', { name: 'Ada', email, password }, undefined, from),
    logIn: (email: string, secret: string, from = {}) =>
      app.request('POST', '/api/login', { email, password: secret }, undefined, from),
  };
}

/** The statuses of `count` requests made one after another. */
async function statuses(count: number, make: (i: number) => Promise<{ status: number }>) {
  const all: number[] = [];
  for (let i = 0; i < count; i++) all.push((await make(i)).status);
  return all;
}
const times = <T>(count: number, value: T): T[] => Array.from({ length: count }, () => value);

describe('failed logins', () => {
  const { clock, signUp, logIn } = useLimited();
  const fail = (email: string, from = {}) => logIn(email, 'wrong horse', from);

  test('answer 429 after 10 for an email, even with the right password, for 15 minutes', async () => {
    await signUp('ada@example.com');
    expect(await statuses(10, () => fail('ada@example.com'))).toEqual(times(10, 401));

    const refused = await logIn(' ADA@Example.com', password);
    expect(refused.status).toBe(429);
    expect(refused.body).toEqual({ error: expect.any(String) });
    expect(refused.cookies).toEqual([]);

    clock.time += 15 * MINUTE - 1000;
    expect((await logIn('ada@example.com', password)).status).toBe(429);
    clock.time += 1000;
    expect((await logIn('ada@example.com', password)).status).toBe(200);
  });

  test('are limited alike for an email that nobody has', async () => {
    expect(await statuses(11, () => fail('nobody@example.com'))).toEqual([...times(10, 401), 429]);
  });

  test('are counted per email and per address', async () => {
    await signUp('grace@example.com');
    await statuses(10, () => fail('grace@example.com'));

    expect((await fail('grace@example.com')).status).toBe(429);
    expect((await fail('other@example.com')).status).toBe(401);
    expect((await logIn('grace@example.com', password, { address: '203.0.113.9' })).status).toBe(200);
  });

  test('are forgotten after a successful login', async () => {
    await signUp('joan@example.com');
    await statuses(9, () => fail('joan@example.com'));
    expect((await logIn('joan@example.com', password)).status).toBe(200);

    expect(await statuses(11, () => fail('joan@example.com'))).toEqual([...times(10, 401), 429]);
  });

  test('made at the same moment cannot pass the limit', async () => {
    const responses = await Promise.all(Array.from({ length: 30 }, () => fail('barbara@example.com')));

    const answered = responses.map((response) => response.status).sort();
    expect(answered).toEqual([...times(10, 401), ...times(20, 429)]);
  });
});

describe('sign-ups', () => {
  const { clock, signUp } = useLimited();

  test('from an address answer 429 after 20, taken emails included, for an hour', async () => {
    const email = (i: number) => (i < 10 ? `user${i}@example.com` : 'user0@example.com');
    expect(await statuses(20, (i) => signUp(email(i)))).toEqual([...times(10, 201), ...times(10, 409)]);

    const refused = await signUp('late@example.com');
    expect(refused.status).toBe(429);
    expect(refused.body).toEqual({ error: expect.any(String) });
    expect((await signUp('elsewhere@example.com', { address: '203.0.113.9' })).status).toBe(201);

    clock.time += 60 * MINUTE - 1000;
    expect((await signUp('late@example.com')).status).toBe(429);
    clock.time += 1000;
    expect((await signUp('late@example.com')).status).toBe(201);
  });

  test('made at the same moment cannot pass the limit', async () => {
    const from = { address: '203.0.113.10' };
    const responses = await Promise.all(Array.from({ length: 25 }, (_, i) => signUp(`at-once${i}@example.com`, from)));

    const answered = responses.map((response) => response.status).sort();
    expect(answered).toEqual([...times(20, 201), ...times(5, 429)]);
  });
});

describe('tuned limits', () => {
  const { clock, signUp, logIn } = useLimited({
    rateLimits: { login: { max: 2, windowSeconds: 60 }, signup: { max: 1, windowSeconds: 120 } },
  });

  test('are the ones applied', async () => {
    expect(await statuses(2, (i) => signUp(`a${i}@example.com`))).toEqual([201, 429]);
    expect(await statuses(3, () => logIn('a0@example.com', 'wrong horse'))).toEqual([401, 401, 429]);

    clock.time += MINUTE;
    expect((await logIn('a0@example.com', password)).status).toBe(200);
    expect((await signUp('b@example.com')).status).toBe(429);
    clock.time += MINUTE;
    expect((await signUp('b@example.com')).status).toBe(201);
  });
});

// So that made-up emails and addresses cannot use up the server's memory.
describe('the number of counters', () => {
  const { logIn } = useLimited({ rateLimits: { maxKeys: 3, login: { max: 1, windowSeconds: 60 } } });
  const fail = (email: string) => logIn(email, 'wrong horse');

  test('is bounded, the oldest making room', async () => {
    for (const email of ['a@x.se', 'b@x.se', 'c@x.se']) expect((await fail(email)).status).toBe(401);
    expect((await fail('a@x.se')).status).toBe(429);

    expect((await fail('d@x.se')).status).toBe(401);

    expect((await fail('b@x.se')).status).toBe(429);
    expect((await fail('a@x.se')).status).toBe(401);
  });
});

/** Which of two sign-ups, one after the other, gets through a limit of one. */
const limitOfOne = { rateLimits: { signup: { max: 1, windowSeconds: 60 } } };
const forwarded = (address: string, header: string) => ({ address, headers: { 'x-forwarded-for': header } });

describe('a forwarded address, when no proxy is configured,', () => {
  const { signUp } = useLimited(limitOfOne);

  test('is not believed', async () => {
    expect((await signUp('a@x.se', forwarded('10.0.0.1', '198.51.100.1'))).status).toBe(201);
    expect((await signUp('b@x.se', forwarded('10.0.0.1', '198.51.100.2'))).status).toBe(429);
  });
});

describe('a forwarded address, when a proxy is configured,', () => {
  const { signUp } = useLimited({ ...limitOfOne, trustProxy: '10.0.0.1' });

  test('counts for requests through that proxy', async () => {
    expect((await signUp('a@x.se', forwarded('10.0.0.1', '198.51.100.1'))).status).toBe(201);
    expect((await signUp('b@x.se', forwarded('10.0.0.1', '198.51.100.2'))).status).toBe(201);
    // What the client wrote comes before what the proxy added, and is not believed.
    expect((await signUp('c@x.se', forwarded('10.0.0.1', '192.0.2.7, 198.51.100.1'))).status).toBe(429);
  });

  test('does not count from anyone else', async () => {
    expect((await signUp('d@x.se', forwarded('203.0.113.9', '198.51.100.3'))).status).toBe(201);
    expect((await signUp('e@x.se', forwarded('203.0.113.9', '198.51.100.4'))).status).toBe(429);
  });
});

// One subscriber usually holds a whole /64, and can send from any address in it.
describe('addresses counted as one', () => {
  const { signUp, logIn } = useLimited({
    rateLimits: { signup: { max: 1, windowSeconds: 60 }, login: { max: 1, windowSeconds: 60 } },
  });
  let n = 0;
  const from = async (address: string) => (await signUp(`v${n++}@x.se`, { address })).status;

  test('are the IPv6 addresses of one /64, however they are written', async () => {
    expect(await from('2001:db8:1:2::1')).toBe(201);
    expect(await from('2001:db8:1:2:ffff:ffff:ffff:ffff')).toBe(429);
    expect(await from('2001:0DB8:0001:0002:0000:0000:0000:0009')).toBe(429);
    expect(await from('2001:db8:1:3::1')).toBe(201);
    expect(await from('fe80::1%eth0')).toBe(201);
    expect(await from('fe80::2')).toBe(429);
  });

  test('are an IPv4 address and its IPv4-mapped form, and no other IPv4 address', async () => {
    expect(await from('203.0.113.1')).toBe(201);
    expect(await from('::ffff:203.0.113.1')).toBe(429);
    expect(await from('::ffff:cb00:7101')).toBe(429);
    expect(await from('::ffff:203.0.113.2')).toBe(201);
    expect(await from('203.0.113.3')).toBe(201);
  });

  test('for failed logins too', async () => {
    const fail = async (address: string) => (await logIn('a@x.se', 'wrong horse', { address })).status;

    expect(await fail('2001:db8:9::1')).toBe(401);
    expect(await fail('2001:db8:9::2')).toBe(429);
  });
});

describe('when the counters are full', () => {
  const { clock, logIn } = useLimited({ rateLimits: { maxKeys: 3, login: { max: 1, windowSeconds: 60 } } });
  const fail = async (email: string) => (await logIn(email, 'wrong horse')).status;

  test('the expired ones are dropped before any live one', async () => {
    await fail('a@x.se');
    await fail('b@x.se');
    clock.time += 30_000;
    await fail('c@x.se');
    clock.time += 30_000; // a and b have expired, c has not.

    expect([await fail('d@x.se'), await fail('e@x.se')]).toEqual([401, 401]);

    expect(await fail('c@x.se')).toBe(429);
  });
});

for (const [kind, trustProxy] of [
  ['a CIDR range', '10.1.0.0/16'],
  ['a list separated by commas', '192.0.2.1, 10.1.2.3'],
] as const) {
  describe(`a proxy configured as ${kind}`, () => {
    const { signUp } = useLimited({ ...limitOfOne, trustProxy });

    test('is believed, and others are not', async () => {
      expect((await signUp('a@x.se', forwarded('10.1.2.3', '198.51.100.1'))).status).toBe(201);
      expect((await signUp('b@x.se', forwarded('10.1.2.3', '198.51.100.2'))).status).toBe(201);
      expect((await signUp('c@x.se', forwarded('10.2.0.1', '198.51.100.3'))).status).toBe(201);
      expect((await signUp('d@x.se', forwarded('10.2.0.1', '198.51.100.4'))).status).toBe(429);
    });
  });
}
