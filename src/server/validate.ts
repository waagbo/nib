import { LIMITS } from '../shared/types.js';
import { HttpError } from './errors.js';

export type Body = Record<string, unknown>;

const fail = (message: string): never => {
  throw new HttpError(400, message);
};

function string(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string') return fail(`${label} must be text`);
  // PostgreSQL cannot store NUL characters.
  if (value.includes('\0')) return fail(`${label} contains an invalid character`);
  if (value.length > max) return fail(`${label} must be at most ${max} characters`);
  return value;
}

/** A required, non-blank line of text, trimmed. */
export function text(value: unknown, label: string, max: number): string {
  if (value === undefined) return fail(`${label} is required`);
  const trimmed = string(value, label, Number.MAX_SAFE_INTEGER).trim();
  if (!trimmed) return fail(`${label} is required`);
  return string(trimmed, label, max);
}

export function email(value: unknown): string {
  const address = text(value, 'Email', LIMITS.email).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/.test(address)) return fail('Enter a valid email address');
  return address;
}

export function password(value: unknown): string {
  if (value === undefined || value === '') return fail('Password is required');
  return string(value, 'Password', LIMITS.passwordMax);
}

export function newPassword(value: unknown): string {
  const result = password(value);
  if (result.length < LIMITS.passwordMin) {
    return fail(`Password must be at least ${LIMITS.passwordMin} characters`);
  }
  return result;
}

export const description = (value: unknown): string =>
  string(value, 'Description', LIMITS.description);

export function dueDate(value: unknown): string | null {
  if (value === null || value === '') return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000')) {
    const date = new Date(`${value}T00:00:00Z`);
    // Rejects days that do not exist, such as 2027-02-30.
    if (!Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)) return value;
  }
  return fail('Due date must be a date such as 2027-03-01, or null');
}

export function position(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    return fail('Position must be a whole number, 0 or more');
  }
  return value;
}

export function isId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

export function id(value: unknown, label: string): number {
  return isId(value) ? value : fail(`${label} must be an id`);
}
