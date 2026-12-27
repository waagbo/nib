/**
 * How many times a login may fail for one email and address. An attempt is counted before the
 * password is checked, and taken back when it was right, so that attempts sent at the same time
 * cannot all get past the limit.
 */
import type { Transaction } from './db.js';
import { HttpError } from './errors.js';

export const DEFAULT_LOGIN_FAILURE_LIMIT = 10;
const WINDOW = `interval '15 minutes'`;

/** Counts an attempt, or answers 429. Gives the id to take it back with. */
export async function countAttempt(tx: Transaction, email: string, address: string, limit: number): Promise<string> {
  const who = [email, address];
  // The email in lower case as the database does it, the same as for the one user per email.
  const key = `sha256(convert_to(lower($1) || ' ' || $2, 'UTF8'))`;
  // Until the transaction ends, others for the same email and address wait here.
  await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended(lower($1) || ' ' || $2, 0))`, who);
  // Old rows go a few at a time. Those another request is deleting are left to it.
  await tx.query(
    `DELETE FROM login_failures WHERE id IN
       (SELECT id FROM login_failures WHERE failed_at <= now() - ${WINDOW} LIMIT 100 FOR UPDATE SKIP LOCKED)`,
  );
  const counted = await tx.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM login_failures WHERE key = ${key} AND failed_at > now() - ${WINDOW}`,
    who,
  );
  if (counted.rows[0]!.count >= limit) throw new HttpError(429, 'Too many failed logins. Try again later.');
  const { rows } = await tx.query<{ id: string }>(`INSERT INTO login_failures (key) VALUES (${key}) RETURNING id`, who);
  return rows[0]!.id;
}

export const takeBackAttempt = (tx: Transaction, id: string) =>
  tx.query('DELETE FROM login_failures WHERE id = $1', [id]);
