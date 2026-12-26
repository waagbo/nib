import { createHash } from 'node:crypto';
import { AppError } from '../errors.js';

/**
 * At most `max` counted attempts per key in any stretch of `windowMs`, kept in memory.
 * A refused attempt is not counted, so it does not make the wait longer.
 */
export function createLimit(max: number, windowMs: number, refusal: string) {
  // When each key's attempts were counted. The keys are in the order they were last used.
  const counted = new Map<string, number[]>();

  /** Forgets the keys at the front that have nothing left to count. */
  function forget(since: number) {
    for (const [key, times] of counted) {
      if (times.at(-1)! > since) break;
      counted.delete(key);
    }
  }

  return {
    /**
     * Counts an attempt before it is made, so that attempts made at the same moment cannot
     * pass the limit together. Returns how to take it back, or throws a 429.
     */
    take(...parts: string[]) {
      // A clock that never jumps, unlike the time of day.
      const now = performance.now();
      const since = now - windowMs;
      forget(since);

      // Hashed, so that a key takes the same room however long its parts are.
      const key = createHash('sha256').update(JSON.stringify(parts)).digest('base64');
      const times = (counted.get(key) ?? []).filter((time) => time > since);
      if (times.length >= max) {
        const minutes = Math.ceil((times[0]! - since) / 60_000);
        throw new AppError(429, `${refusal}, try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`);
      }
      times.push(now);
      counted.delete(key);
      counted.set(key, times);

      return () => {
        const left = counted.get(key);
        const at = left?.lastIndexOf(now) ?? -1;
        if (at < 0) return;
        left!.splice(at, 1);
        if (!left!.length) counted.delete(key);
      };
    },

    /** How many keys are held. */
    get size() {
      return counted.size;
    },
  };
}
