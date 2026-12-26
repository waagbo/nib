/** Counts events per key within a sliding window, in memory. */
export class Limiter {
  private readonly events = new Map<string, number[]>();
  private nextSweep = 0;

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * Counts one event and returns a function that takes it back, or returns null
   * when the key is full. Counting before the slow work means that requests sent
   * at the same moment cannot all slip through.
   */
  take(key: string): (() => void) | null {
    const now = this.now();
    this.sweep(now);
    const recent = (this.events.get(key) ?? []).filter((time) => time > now - this.windowMs);
    if (recent.length >= this.max) return null;
    recent.push(now);
    this.events.set(key, recent);
    return () => {
      const times = this.events.get(key);
      const index = times?.indexOf(now) ?? -1;
      if (index >= 0) times!.splice(index, 1);
    };
  }

  private sweep(now: number) {
    if (now < this.nextSweep) return;
    this.nextSweep = now + this.windowMs;
    for (const [key, times] of this.events) {
      if (times.every((time) => time <= now - this.windowMs)) this.events.delete(key);
    }
  }
}
