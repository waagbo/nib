/**
 * Rate limits, counted in memory: a restart forgets them. Memory stays bounded whatever a stranger sends,
 * because a key has a fixed size and at most `max` times, and a limit has at most `MAX_KEYS` keys.
 */
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { tooMany } from './errors.js';

const MINUTE = 60_000;
/** Past this, the key that was asked for longest ago is forgotten. */
const MAX_KEYS = 100_000;

export class RateLimit {
  /** The times that count against each key, oldest first. The map is in the order of the last use. */
  private readonly counted = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly refusal: string,
  ) {}

  /**
   * Counts one use for what `parts` name, or refuses it with a 429 when there have been `max` in the last
   * window. It is counted at once, so that requests under way count too; the returned function takes it back.
   */
  take(...parts: string[]): () => void {
    // A new string of a fixed size: the parts may be long, or hold on to a long header.
    const key = createHash('sha256').update(JSON.stringify(parts)).digest('base64');
    // A clock that does not jump when the system time is set.
    const now = performance.now();
    // One array for as long as the key is kept, as the functions returned earlier take back from it.
    const times = this.counted.get(key) ?? [];
    while (times.length && times[0]! <= now - this.windowMs) times.shift();
    this.counted.delete(key);
    this.counted.set(key, times);
    this.forget(now);
    if (times.length >= this.max) {
      const waitMs = times[0]! + this.windowMs - now;
      const minutes = Math.ceil(waitMs / MINUTE);
      throw tooMany(
        `${this.refusal} Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
        Math.ceil(waitMs / 1000),
      );
    }
    times.push(now);
    return () => {
      const index = times.indexOf(now);
      if (index !== -1) times.splice(index, 1);
    };
  }

  /** Drops the keys that nothing counts against any more, and the oldest ones past the most that are kept. */
  private forget(now: number) {
    for (const [key, times] of this.counted) {
      const last = times.at(-1);
      // The key in use is at the end, and may not have its time yet.
      const spent = this.counted.size > 1 && (last === undefined || last <= now - this.windowMs);
      if (!spent && this.counted.size <= MAX_KEYS) return;
      this.counted.delete(key);
    }
  }
}

export const rateLimits = () => ({
  loginAttempts: new RateLimit(100, 15 * MINUTE, 'Too many login attempts.'),
  failedLogins: new RateLimit(10, 15 * MINUTE, 'Too many failed logins for this email.'),
  signUps: new RateLimit(10, 60 * MINUTE, 'Too many sign-ups from your address.'),
  memberAdditions: new RateLimit(30, 60 * MINUTE, 'Too many member additions from your address.'),
});

/**
 * What a visitor's address is counted as. An IPv4 address counts alone. One household or machine usually
 * has a whole /64 of IPv6 addresses, so those count together. `forwarded` is what the proxy says, which
 * counts only when it is an address; otherwise the address of the connection does.
 */
export function addressKey(forwarded: string, connection: string): string {
  const address = isIP(forwarded) ? forwarded : connection;
  if (isIP(address) !== 6) return address;
  // The URL parser writes every spelling of an address the same way, with hexadecimal groups only.
  const host = new URL(`http://[${address.replace(/%.*$/, '')}]`).hostname.slice(1, -1);
  const [head = '', tail] = host.split('::');
  const before = head ? head.split(':') : [];
  const after = tail ? tail.split(':') : [];
  const groups = [...before, ...Array<string>(8 - before.length - after.length).fill('0'), ...after];
  // An IPv4 address written as an IPv6 one.
  if (groups.slice(0, 6).join(':') === '0:0:0:0:0:ffff') {
    return groups
      .slice(6)
      .flatMap((group) => [parseInt(group, 16) >> 8, parseInt(group, 16) & 255])
      .join('.');
  }
  return `${groups.slice(0, 4).join(':')}::/64`;
}
