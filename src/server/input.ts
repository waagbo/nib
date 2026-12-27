import { HttpError } from './errors.js';

export function field(body: unknown, name: string): unknown {
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>)[name] : undefined;
}

/** A text the user typed: trimmed, not empty, and storable. */
export function requiredText(body: unknown, name: string, message: string): string {
  const value = field(body, name);
  const text = typeof value === 'string' ? value.trim() : '';
  // PostgreSQL cannot store a NUL character.
  if (!text || text.includes('\0')) throw new HttpError(400, message);
  return text;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

/** A place in a list or a row of lists, counted from 0. */
export const isPosition = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** The id the web app gave to something it asks us to create, so that a retry finds it. */
export function optionalId(body: unknown): string | undefined {
  const id = field(body, 'id');
  if (id === undefined || isId(id)) return id;
  throw new HttpError(400, 'The id must be a UUID.');
}

/** A calendar day such as 2027-03-01, or null. The database has no year 0. */
export function dateOrNull(value: unknown, message: string): string | null {
  if (value === null) return null;
  const parts = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (parts) {
    const [, year, month, day] = parts.map(Number) as [number, number, number, number];
    // A day that the month does not have rolls over into another month.
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    if (year > 0 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) return parts[0];
  }
  throw new HttpError(400, message);
}
