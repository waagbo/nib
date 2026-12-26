/** Counts attempts per key over a sliding window, in memory. */
export function attemptLimit(max: number, windowMs: number) {
  const attempts = new Map<string, number[]>();
  let sweepAt = Date.now() + windowMs;

  const recent = (key: string) => (attempts.get(key) ?? []).filter((at) => at > Date.now() - windowMs);

  return {
    /**
     * Counts an attempt and returns true, or returns false when the key has used them all. Counting before the work
     * is done stops attempts sent at once from all getting through.
     */
    take(key: string): boolean {
      if (Date.now() > sweepAt) {
        for (const old of attempts.keys()) if (recent(old).length === 0) attempts.delete(old);
        sweepAt = Date.now() + windowMs;
      }
      const times = recent(key);
      if (times.length >= max) return false;
      attempts.set(key, [...times, Date.now()]);
      return true;
    },
    /** Takes back the latest attempt, when it turned out not to count. */
    giveBack(key: string) {
      attempts.get(key)?.pop();
    },
  };
}
