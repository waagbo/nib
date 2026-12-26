import { createHash } from 'node:crypto';

export interface Limit {
  /** How many are let through in one window. */
  max: number;
  /** A window starts with the first one counted. */
  windowSeconds: number;
}

export interface Counter {
  /**
   * Counts one more for the key, or answers false when it has had its share.
   * Counting and checking are one step, so requests arriving together cannot
   * all pass. Count before doing the work, not after.
   */
  take(key: string[]): boolean;
  clear(key: string[]): void;
}

/** Counts in memory, holding at most `maxKeys` keys: the oldest makes room for a new one. */
export function counter({ max, windowSeconds }: Limit, maxKeys: number, now: () => Date): Counter {
  // A Map keeps the order of insertion, which here is also the order in which the windows end.
  const windows = new Map<string, { count: number; endsAt: number }>();
  // A digest, so that a long key takes no more room than a short one.
  const digest = (key: string[]) => createHash('sha256').update(JSON.stringify(key)).digest('base64');

  return {
    take(key) {
      const time = now().getTime();
      const id = digest(key);
      const window = windows.get(id);
      if (window && time < window.endsAt) {
        if (window.count >= max) return false;
        window.count++;
        return true;
      }
      windows.delete(id);
      for (const [oldest, { endsAt }] of windows) {
        if (time < endsAt && windows.size < maxKeys) break;
        windows.delete(oldest);
      }
      windows.set(id, { count: 1, endsAt: time + windowSeconds * 1000 });
      return true;
    },
    clear(key) {
      windows.delete(digest(key));
    },
  };
}

export interface RateLimits {
  /** Failed logins per email and IP address. */
  login: Limit;
  /** Sign-up attempts per IP address. */
  signup: Limit;
  /** The most emails and addresses each of the two remembers. */
  maxKeys: number;
}

export const DEFAULT_RATE_LIMITS: RateLimits = {
  login: { max: 10, windowSeconds: 15 * 60 },
  signup: { max: 20, windowSeconds: 60 * 60 },
  maxKeys: 100_000,
};
