import { LIMITS } from '../shared/types.js';
import { HttpError, notFound } from './errors.js';

export type Body = Record<string, unknown>;

export function object(body: unknown): Body {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'Send a JSON object');
  }
  return body as Body;
}

function string(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new HttpError(400, `${label} is required`);
  // PostgreSQL cannot store the NUL character.
  if (value.includes('\0')) throw new HttpError(400, `${label} has a character that is not allowed`);
  return value;
}

function atMost(value: string, max: number, label: string): string {
  if ([...value].length > max) {
    throw new HttpError(400, `${label} can be at most ${max} characters`);
  }
  return value;
}

/** A single line that must have something in it. */
export function line(value: unknown, label: string, max: number): string {
  const trimmed = string(value, label).trim();
  if (!trimmed) throw new HttpError(400, `${label} is required`);
  return atMost(trimmed, max, label);
}

export function email(value: unknown): string {
  const address = line(value, 'Email', LIMITS.email);
  if (!/^[^\s@]+@[^\s@]+$/.test(address)) throw new HttpError(400, 'That is not an email address');
  return address;
}

export function password(value: unknown): string {
  return string(value, 'Password');
}

export function description(value: unknown): string {
  return atMost(string(value, 'Description'), LIMITS.description, 'Description');
}

export function dueDate(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000')) {
    const date = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)) return value;
  }
  throw new HttpError(400, 'Due date must be a date such as 2027-03-01, or null');
}

export function position(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new HttpError(400, 'Position must be a whole number, 0 or more');
  }
  return value;
}

const isId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2147483647;

export function id(value: unknown, label: string): number {
  if (!isId(value)) throw new HttpError(400, `${label} must be an id`);
  return value;
}

/** An id from the address. Anything else cannot exist. */
export function pathId(value: string): number {
  const number = /^\d+$/.test(value) ? Number(value) : 0;
  if (!isId(number)) throw notFound();
  return number;
}
