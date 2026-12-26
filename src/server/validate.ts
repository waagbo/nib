import { LIMITS } from '../shared/types.js';
import { HttpError } from './errors.js';

export type Body = Record<string, unknown>;

export function asBody(value: unknown): Body {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Body) : {};
}

const bad = (message: string) => new HttpError(400, message);

function string(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string') throw bad(`${field} must be text`);
  // PostgreSQL cannot store the null character.
  if (value.includes('\0')) throw bad(`${field} has a character that is not allowed`);
  if (value.length > max) throw bad(`${field} can be at most ${max} characters`);
  return value;
}

export function requiredText(value: unknown, field: string, max: number): string {
  if (value === undefined) throw bad(`${field} is required`);
  const text = string(value, field, max).trim();
  if (!text) throw bad(`${field} is required`);
  return text;
}

export function description(value: unknown): string {
  return string(value, 'description', LIMITS.description);
}

export function email(value: unknown): string {
  const text = requiredText(value, 'email', LIMITS.email).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/.test(text)) throw bad('email is not a valid address');
  return text;
}

export function newPassword(value: unknown): string {
  if (value === undefined) throw bad('password is required');
  const text = string(value, 'password', LIMITS.passwordMax);
  if (text.length < LIMITS.passwordMin) {
    throw bad(`password must be at least ${LIMITS.passwordMin} characters`);
  }
  return text;
}

export function dueDate(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T00:00:00Z`);
    // Refuses days that do not exist, such as 30 February.
    if (!Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)) return value;
  }
  throw bad('dueDate must be a date such as 2027-03-01, or null');
}

const MAX_INT = 2_147_483_647;

export function isId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_INT;
}

export function id(value: unknown, field: string): number {
  if (!isId(value)) throw bad(`${field} must be an id`);
  return value;
}

export function position(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw bad('position must be a whole number, 0 or higher');
  }
  return value;
}
