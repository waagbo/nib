import { AppError } from '../errors.js';

export type Body = Record<string, unknown>;

export function object(body: unknown): Body {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new AppError(400, 'The body must be a JSON object');
  }
  return body as Body;
}

function string(body: Body, field: string) {
  const value = body[field];
  if (typeof value !== 'string') throw new AppError(400, `The ${field} is required`);
  // PostgreSQL cannot store this character.
  if (value.includes('\0')) throw new AppError(400, `The ${field} has a character that is not allowed`);
  return value;
}

const length = (value: string) => [...value].length;

/** A name or title: trimmed, not empty, and at most `max` characters. */
export function text(body: Body, field: string, max: number) {
  const value = string(body, field).trim();
  if (!value) throw new AppError(400, `The ${field} is required`);
  if (length(value) > max) throw new AppError(400, `The ${field} can have at most ${max} characters`);
  return value;
}

/** Plain text, kept as it was typed; it may be empty. */
export function description(body: Body) {
  const value = string(body, 'description');
  if (length(value) > 10_000) throw new AppError(400, 'The description can have at most 10000 characters');
  return value;
}

/** A day such as `2027-03-01`, or null for none. */
export function dueDate(body: Body) {
  const value = body.dueDate;
  if (value === null) return null;
  // A day that does not exist, such as 30 February, comes out of Date as another one. There is no year 0.
  if (typeof value === 'string' && /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) {
    const day = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(day.getTime()) && day.toISOString().startsWith(value)) return value;
  }
  throw new AppError(400, 'The due date must be a date such as 2027-03-01, or null');
}

export function email(body: Body) {
  const value = text(body, 'email', 254);
  if (!/^[^\s@]+@[^\s@]+$/.test(value)) throw new AppError(400, 'That is not an email address');
  return value;
}

export function newPassword(body: Body) {
  const value = string(body, 'password');
  if (length(value) < 8 || length(value) > 200) {
    throw new AppError(400, 'The password must have 8 to 200 characters');
  }
  return value;
}

/** An email that is only looked up, so that one that cannot exist is simply not found. */
export const lookupEmail = (body: Body) => string(body, 'email').trim();

export function credentials(body: Body) {
  return { email: lookupEmail(body), password: string(body, 'password') };
}

const MAX_ID = 2_147_483_647;

const isId = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) > 0 && (value as number) <= MAX_ID;

/** An id from the URL. One that cannot exist is simply not found. */
export function pathId(value: string) {
  const id = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!isId(id)) throw new AppError(404, 'Not found');
  return id;
}

export function bodyId(body: Body, field: string) {
  const value = body[field];
  if (!isId(value)) throw new AppError(400, `The ${field} is not valid`);
  return value;
}

/** The user a card is given to, or null for nobody. */
export const assigneeId = (body: Body) => (body.assigneeId === null ? null : bodyId(body, 'assigneeId'));

export function position(body: Body) {
  const value = body.position;
  if (!Number.isInteger(value) || (value as number) < 0) {
    throw new AppError(400, 'The position must be a whole number from 0');
  }
  return value as number;
}
