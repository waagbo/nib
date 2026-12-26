import { LIMITS } from '../shared/types.js';
import { HttpError } from './errors.js';

export type Body = Record<string, unknown>;

const bad = (message: string) => new HttpError(400, message);

export function object(body: unknown): Body {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw bad('Send a JSON object');
  }
  return body as Body;
}

function string(value: unknown, field: string): string {
  if (typeof value !== 'string') throw bad(`${field} must be text`);
  // PostgreSQL cannot store this character.
  if (value.includes('\u0000')) throw bad(`${field} has a character that is not allowed`);
  return value;
}

/** Counts characters as a person does, so an emoji is one. */
const length = (value: string) => [...value].length;

function required(value: unknown, field: string, max: number): string {
  const text = string(value, field).trim();
  if (!text) throw bad(`${field} is required`);
  if (length(text) > max) throw bad(`${field} can have up to ${max} characters`);
  return text;
}

export const name = (value: unknown) => required(value, 'Name', LIMITS.name);
export const title = (value: unknown) => required(value, 'Title', LIMITS.cardTitle);

export function description(value: unknown): string {
  const text = string(value, 'Description');
  if (length(text) > LIMITS.description) {
    throw bad(`Description can have up to ${LIMITS.description} characters`);
  }
  return text;
}

export function email(value: unknown): string {
  const text = required(value, 'Email', LIMITS.email).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/.test(text)) throw bad('That is not an email address');
  return text;
}

export function password(value: unknown): string {
  const text = string(value, 'Password');
  if (length(text) > LIMITS.passwordMax) {
    throw bad(`Password can have up to ${LIMITS.passwordMax} characters`);
  }
  return text;
}

export function newPassword(value: unknown): string {
  const text = password(value);
  if (length(text) < LIMITS.passwordMin) {
    throw bad(`Password needs at least ${LIMITS.passwordMin} characters`);
  }
  return text;
}

export function dueDate(value: unknown): string | null {
  if (value === null) return null;
  const text = string(value, 'Due date');
  const time = /^\d{4}-\d{2}-\d{2}$/.test(text) ? Date.parse(`${text}T00:00:00Z`) : NaN;
  // The round trip refuses days such as 30 February.
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== text || text < '0001') {
    throw bad('Due date must be a date such as 2027-03-01');
  }
  return text;
}

const MAX_ID = 2_147_483_647;
const isId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_ID;

export function id(value: unknown, field: string): number {
  if (!isId(value)) throw bad(`${field} must be an id`);
  return value;
}

export function position(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw bad('Position must be a whole number, 0 or more');
  }
  return value;
}

/** An id from the address. One that cannot exist is simply not found. */
export function pathId(value: string): number {
  const number = /^\d+$/.test(value) ? Number(value) : 0;
  if (!isId(number)) throw new HttpError(404, 'Not found');
  return number;
}
