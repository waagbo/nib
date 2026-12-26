import { LIMITS } from "../shared/types.js";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type Body = Record<string, unknown>;

export function bodyOf(body: unknown): Body {
  return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Body) : {};
}

/** A required, trimmed, non-empty single value such as a name or a title. */
export function text(body: Body, field: string, max: number): string {
  const value = body[field];
  if (typeof value !== "string" || !value.trim()) throw new HttpError(400, `${field} is required`);
  return checkText(value.trim(), field, max);
}

export function checkText(value: string, field: string, max: number): string {
  if (value.length > max) throw new HttpError(400, `${field} can be at most ${max} characters`);
  // PostgreSQL cannot store a NUL character.
  if (value.includes("\0")) throw new HttpError(400, `${field} contains an invalid character`);
  return value;
}

export function email(body: Body): string {
  const value = text(body, "email", LIMITS.email).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/.test(value)) throw new HttpError(400, "email is not a valid address");
  return value;
}

const MAX_ID = 2 ** 31 - 1;

function isId(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_ID;
}

/** An id from the URL. Anything that cannot be an id cannot be found either. */
export function pathId(value: unknown): number {
  const id = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : NaN;
  if (!isId(id)) throw new HttpError(404, "not found");
  return id;
}

export function bodyId(value: unknown, field: string): number {
  if (!isId(value)) throw new HttpError(400, `${field} must be an id`);
  return value;
}

export function position(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new HttpError(400, "position must be a whole number, 0 or more");
  }
  return value;
}

export function dueDate(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith("0000")) {
    const date = new Date(`${value}T00:00:00Z`);
    // Rejects dates such as 2027-02-30, which Date would roll over into March.
    if (!Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)) return value;
  }
  throw new HttpError(400, "dueDate must be a date such as 2027-03-01, or null");
}
