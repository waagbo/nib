import { invalid } from "./errors.js";

export type Body = Record<string, unknown>;

export function bodyOf(body: unknown): Body {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw invalid("The request needs a JSON object");
  }
  return body as Body;
}

function textValue(value: unknown, label: string): string {
  if (typeof value !== "string") throw invalid(`${label} must be text`);
  // PostgreSQL cannot store this character.
  if (value.includes("\u0000")) throw invalid(`${label} has a character that cannot be saved`);
  return value;
}

/** Text whose length, in characters, is from `min` to `max`. */
export function text(value: unknown, label: string, { min = 1, max = 100, trim = true } = {}): string {
  const raw = textValue(value, label);
  const result = trim ? raw.trim() : raw;
  const length = [...result].length;
  if (length < min) throw invalid(min === 1 ? `${label} is required` : `${label} needs at least ${min} characters`);
  if (length > max) throw invalid(`${label} can have at most ${max.toLocaleString("en")} characters`);
  return result;
}

export const name = (value: unknown) => text(value, "Name");
export const email = (value: unknown) => text(value, "Email", { max: 254 });
export const password = (value: unknown) => text(value, "Password", { min: 8, max: 200, trim: false });
export const title = (value: unknown) => text(value, "Title", { max: 200 });
export const description = (value: unknown) =>
  text(value, "Description", { min: 0, max: 10_000, trim: false });

export function dueDate(value: unknown): string | null {
  if (value === null) return null;
  const match = typeof value === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match) {
    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    if (year > 0 && date.toISOString().startsWith(value as string)) return value as string;
  }
  throw invalid("Due date must be a date such as 2027-03-01, or null");
}

const MAX_ID = 2 ** 31 - 1;
const isId = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) > 0 && (value as number) <= MAX_ID;

export function id(value: unknown, label: string): number {
  if (!isId(value)) throw invalid(`${label} must be an id`);
  return value;
}

export function position(value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 0) throw invalid("Position must be a whole number from 0");
  return value as number;
}

/** An id in a path; anything else names nothing. */
export function pathId(value: string): number | null {
  const number = /^[1-9]\d{0,9}$/.test(value) ? Number(value) : null;
  return isId(number) ? number : null;
}
