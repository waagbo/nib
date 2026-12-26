import { HttpError } from './errors.js'

/**
 * Allows `max` attempts per key within a window that starts at the first one. An attempt is counted
 * before its outcome is known, so attempts made at the same moment cannot slip past the limit.
 * The counts are in memory and reset on a restart.
 */
export function limiter(max: number, windowMs: number) {
  const counts = new Map<string, { count: number; until: number }>()
  let pruneAt = 0

  return {
    /** Counts one attempt, or throws 429. The result takes this attempt back. */
    attempt(key: string) {
      const now = Date.now()
      if (now >= pruneAt) {
        for (const [k, entry] of counts) if (entry.until <= now) counts.delete(k)
        pruneAt = now + windowMs
      }
      let entry = counts.get(key)
      if (!entry || entry.until <= now) {
        entry = { count: 0, until: now + windowMs }
        counts.set(key, entry)
      }
      if (entry.count >= max) throw new HttpError(429, 'Too many attempts. Try again later.')
      entry.count++
      return () => {
        entry.count--
      }
    },
  }
}
