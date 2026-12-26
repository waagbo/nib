import { HttpError, notFound } from "./errors.js";

export type Body = Record<string, unknown>;

export function object(body: unknown): Body {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new HttpError(400, "The body must be a JSON object");
  }
  return body as Body;
}

export function text(value: unknown, label: string): string {
  if (typeof value !== "string") throw new HttpError(400, `${label} is required`);
  // PostgreSQL cannot store the NUL character.
  if (value.includes("\u0000")) throw new HttpError(400, `${label} has a character that cannot be saved`);
  return value;
}

const length = (value: string) => [...value].length;

/** A required, trimmed line of at most `max` characters. */
export function line(value: unknown, label: string, max: number): string {
  const trimmed = text(value, label).trim();
  if (!trimmed) throw new HttpError(400, `${label} is required`);
  if (length(trimmed) > max) throw new HttpError(400, `${label} can have up to ${max} characters`);
  return trimmed;
}

export const emailAddress = (value: unknown) => line(value, "Email", 254).toLowerCase();

export function newPassword(value: unknown): string {
  const password = text(value, "Password");
  if (length(password) < 8) throw new HttpError(400, "A password needs at least 8 characters");
  return password;
}

/** Whether a number could be an id in the database. */
export const isId = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2 ** 31 - 1;

/** An id from the address. Anything else is something that does not exist. */
export function id(value: unknown): number {
  const number = typeof value === "string" && /^\d{1,10}$/.test(value) ? Number(value) : value;
  if (!isId(number)) throw notFound();
  return number;
}

/** Text kept as it was written, of at most `max` characters. */
export function longText(value: unknown, label: string, max: number): string {
  const written = text(value, label);
  if (length(written) > max) throw new HttpError(400, `${label} can have up to ${max} characters`);
  return written;
}

/** A calendar date such as `2027-03-01`. */
export function date(value: unknown): string {
  const written = text(value, "Due date");
  const parsed = new Date(`${written}T00:00:00Z`);
  const exists = /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(written) && !Number.isNaN(parsed.getTime());
  // A date such as 2027-02-30 is read as a day in March.
  if (!exists || !parsed.toISOString().startsWith(written)) throw new HttpError(400, "That is not a date");
  return written;
}
