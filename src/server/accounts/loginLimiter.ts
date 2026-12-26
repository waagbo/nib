const limit = 10;
const windowMs = 15 * 60 * 1000;

/** Failed logins for each pair of email and client address, held in memory. */
export function createLoginLimiter(now: () => number) {
  const failures = new Map<string, number[]>();
  let nextSweep = 0;

  const recent = (times: number[]) => times.filter((time) => time > now() - windowMs);

  function sweep() {
    if (now() < nextSweep) return;
    nextSweep = now() + windowMs;
    for (const [key, times] of failures) if (recent(times).length === 0) failures.delete(key);
  }

  return {
    /**
     * The email must already be lower-cased the way the database compares it, or two spellings
     * of one account would be counted apart.
     *
     * Counts a try as failed before its password is checked, so that tries sent at once
     * can't slip past. Returns how to take that back, or null when the pair is blocked.
     */
    attempt(email: string, address: string): { succeeded: () => void } | null {
      sweep();
      const key = JSON.stringify([email, address]);
      const times = recent(failures.get(key) ?? []);
      if (times.length >= limit) return null;
      const time = now();
      failures.set(key, [...times, time]);
      return {
        succeeded() {
          const current = failures.get(key) ?? [];
          const index = current.indexOf(time);
          if (index >= 0) current.splice(index, 1);
        },
      };
    },
  };
}
