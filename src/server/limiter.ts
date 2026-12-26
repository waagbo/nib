/** Counts attempts per key within a sliding window. Kept in memory, so a restart resets it. */
export class Limiter {
  private attempts = new Map<string, number[]>();
  private nextSweep = 0;

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number,
  ) {}

  /**
   * Counts one attempt, or returns null when the key has none left. Counting before the work is
   * done keeps attempts that arrive at the same time within the limit. The returned function
   * takes the attempt back.
   */
  take(key: string): (() => void) | null {
    const now = this.now();
    this.sweep(now);
    const recent = (this.attempts.get(key) ?? []).filter((time) => time > now - this.windowMs);
    if (recent.length >= this.max) return null;
    recent.push(now);
    this.attempts.set(key, recent);
    return () => {
      const times = this.attempts.get(key);
      const index = times?.indexOf(now) ?? -1;
      if (index >= 0) times!.splice(index, 1);
    };
  }

  private sweep(now: number) {
    if (now < this.nextSweep) return;
    this.nextSweep = now + this.windowMs;
    for (const [key, times] of this.attempts) {
      if (times.every((time) => time <= now - this.windowMs)) this.attempts.delete(key);
    }
  }
}
