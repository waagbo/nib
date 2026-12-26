import { isDate } from "../shared/dates.js";
import { limits } from "../shared/types.js";
import { HttpError } from "./errors.js";

export type Body = Record<string, unknown>;

export function body(value: unknown): Body {
  if (value === undefined) return {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new HttpError(400, "The body must be a JSON object");
  }
  return value as Body;
}

function string(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new HttpError(400, `${field} is required`);
  // PostgreSQL cannot store the NUL character.
  if (value.includes("\0")) throw new HttpError(400, `${field} has a character that is not allowed`);
  if (value.length > max) throw new HttpError(400, `${field} can be at most ${max} characters`);
  return value;
}

/** A trimmed string that may not be empty. */
export function text(value: unknown, field: string, max: number): string {
  const trimmed = typeof value === "string" ? value.trim() : value;
  const result = string(trimmed, field, max);
  if (!result) throw new HttpError(400, `${field} is required`);
  return result;
}

export function email(value: unknown): string {
  const result = text(value, "email", limits.email).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/.test(result)) throw new HttpError(400, "email is not an email address");
  return result;
}

export function password(value: unknown): string {
  return string(value, "password", limits.passwordMax);
}

export function newPassword(value: unknown): string {
  const result = password(value);
  if (result.length < limits.passwordMin) {
    throw new HttpError(400, `password must be at least ${limits.passwordMin} characters`);
  }
  return result;
}

export function description(value: unknown): string {
  return string(value, "description", limits.description);
}

export function dueDate(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== "string" || !isDate(value)) {
    throw new HttpError(400, "dueDate must be a date such as 2027-03-01, or null");
  }
  return value;
}

const maxId = 2_147_483_647;

export function position(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new HttpError(400, "position must be a whole number, 0 or more");
  }
  return value;
}

export function id(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > maxId) {
    throw new HttpError(400, `${field} must be an id`);
  }
  return value;
}

/** An id from the path. One that cannot exist is simply not found. */
export function pathId(value: unknown): number {
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value) || Number(value) > maxId) {
    throw new HttpError(404, "Not found");
  }
  return Number(value);
}
