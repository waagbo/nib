import { HttpError } from "../errors.js";

const windowMs = 15 * 60_000;

interface Pair {
  /** When each wrong password of the last 15 minutes was tried. */
  failures: number[];
  /** Checks under way. Each may turn out to be one more wrong password. */
  checking: number;
  waiting: (() => void)[];
}

/**
 * Pauses login after `limit` wrong passwords for one key within 15 minutes.
 * The count is held in memory.
 */
export function createLoginPause(limit: number, now: () => number) {
  const pairs = new Map<string, Pair>();
  let swept = now();

  const forgetOld = (pair: Pair) => {
    pair.failures = pair.failures.filter((time) => now() - time < windowMs);
  };

  // So that pairs tried once do not stay for good.
  function sweep() {
    if (now() - swept < windowMs) return;
    swept = now();
    for (const [key, pair] of pairs) {
      forgetOld(pair);
      if (pair.failures.length === 0 && pair.checking === 0 && pair.waiting.length === 0) pairs.delete(key);
    }
  }

  /**
   * Runs `check`, which gives `undefined` for a wrong password, unless the key
   * is paused. However many attempts come at once, no more than `limit` wrong
   * passwords are checked.
   */
  async function attempt<Result>(key: string, check: () => Promise<Result | undefined>) {
    sweep();
    let pair = pairs.get(key);
    if (!pair) pairs.set(key, (pair = { failures: [], checking: 0, waiting: [] }));
    for (;;) {
      forgetOld(pair);
      if (pair.failures.length >= limit) {
        const minutes = Math.ceil((pair.failures[0]! + windowMs - now()) / 60_000);
        const wait = minutes === 1 ? "1 minute" : `${minutes} minutes`;
        throw new HttpError(429, `Too many wrong passwords. Try again in ${wait}.`);
      }
      if (pair.failures.length + pair.checking < limit) break;
      // Those under way could use up the limit: see how they turn out.
      await new Promise<void>((resolve) => pair.waiting.push(resolve));
    }
    pair.checking++;
    try {
      const result = await check();
      if (result === undefined) pair.failures.push(now());
      return result;
    } finally {
      pair.checking--;
      pair.waiting.splice(0).forEach((resume) => resume());
    }
  }

  /** The keys that are kept in memory. */
  const held = () => [...pairs.keys()];
  return Object.assign(attempt, { held });
}
