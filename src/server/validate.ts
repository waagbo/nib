import { HttpError } from './errors.js';

const invalid = (message: string) => new HttpError(400, message);

export type Body = Record<string, unknown>;

export function object(body: unknown): Body {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw invalid('Send a JSON object');
  return body as Body;
}

/** Text of min to max characters. PostgreSQL cannot store the NUL character. */
export function text(value: unknown, what: string, min: number, max: number): string {
  if (typeof value !== 'string') throw invalid(`${what} is required`);
  if (value.includes('\0')) throw invalid(`${what} has a character that cannot be stored`);
  const length = [...value].length;
  if (length < min) throw invalid(min === 1 ? `${what} is required` : `${what} needs at least ${min} characters`);
  if (length > max) throw invalid(`${what} can have at most ${max.toLocaleString('en')} characters`);
  return value;
}

/** A name or a title: surrounding spaces do not count. */
export const label = (value: unknown, what: string, max: number) =>
  text(typeof value === 'string' ? value.trim() : value, what, 1, max);

export const normalEmail = (value: string) => value.trim().toLowerCase();

export function email(value: unknown): string {
  const address = text(typeof value === 'string' ? normalEmail(value) : value, 'Email', 1, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw invalid('That does not look like an email address');
  return address;
}

export function position(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) throw invalid('Position must be a whole number from 0');
  return value;
}

export function dueDate(value: unknown): string | null {
  if (value === null) return null;
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : undefined;
  // A day that does not exist, such as 30 February, comes out as another day.
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || value.startsWith('0000')) {
    throw invalid('Due date must be a date such as 2027-03-01');
  }
  return value as string;
}
