/**
 * How many times a login may fail for one email and address. An attempt is counted before the
 * password is checked, so that attempts sent at the same time cannot all get past the limit. It
 * stays counted only if the password was wrong.
 */
import type { Transaction } from './db.js';
import { HttpError } from './errors.js';

export const DEFAULT_LOGIN_FAILURE_LIMIT = 10;
const WINDOW = `interval '15 minutes'`;
/** An attempt still under way counts this long: longer than a request may take, so then it is dead. */
const UNDER_WAY = `interval '10 seconds'`;
/** The email `$1` in lower case as the database does it, as for the one user per email, and address `$2`. */
const WHO = `lower($1) || ' ' || $2`;

/** Counts an attempt, or answers 429. Gives the id to settle it with. */
export async function countAttempt(tx: Transaction, email: string, address: string, limit: number): Promise<string> {
  const who = [email, address];
  const key = `sha256(convert_to(${WHO}, 'UTF8'))`;
  // Until the transaction ends, others for the same email and address wait here.
  await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended(${WHO}, 0))`, who);
  // Old rows go a few at a time. Those another request is deleting are left to it.
  await tx.query(
    `DELETE FROM login_failures WHERE id IN
       (SELECT id FROM login_failures WHERE attempted_at <= now() - ${WINDOW} LIMIT 100 FOR UPDATE SKIP LOCKED)`,
  );
  const counted = await tx.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM login_failures WHERE key = ${key}
        AND attempted_at > now() - CASE WHEN failed THEN ${WINDOW} ELSE ${UNDER_WAY} END`,
    who,
  );
  if (counted.rows[0]!.count >= limit) throw new HttpError(429, 'Too many failed logins. Try again later.');
  const { rows } = await tx.query<{ id: string }>(`INSERT INTO login_failures (key) VALUES (${key}) RETURNING id`, who);
  return rows[0]!.id;
}

/** The password was wrong. */
export const markFailed = (tx: Transaction, id: string) =>
  tx.query('UPDATE login_failures SET failed = true WHERE id = $1', [id]);

/** The password was right. */
export const forgetAttempt = (tx: Transaction, id: string) =>
  tx.query('DELETE FROM login_failures WHERE id = $1', [id]);
