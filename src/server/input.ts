import { isId } from "./access.js";
import { HttpError } from "./errors.js";

/**
 * Reads a text field of a JSON body, or answers 400. Lengths are counted in characters,
 * after trimming when `trim` is set.
 */
export function textField(
  body: unknown,
  name: string,
  { min = 1, max, trim = false }: { min?: number; max: number; trim?: boolean },
): string {
  const raw = field(body, name);
  if (typeof raw !== "string") throw new HttpError(400, `Enter the ${name}`);
  const value = trim ? raw.trim() : raw;
  const length = [...value].length;
  if (length === 0 && min > 0) throw new HttpError(400, `Enter the ${name}`);
  if (length < min) throw new HttpError(400, `The ${name} must be at least ${min} characters`);
  if (length > max) throw new HttpError(400, `The ${name} can be at most ${max} characters`);
  // PostgreSQL cannot store this character in text.
  if (value.includes("\0")) throw new HttpError(400, `The ${name} has a character that is not allowed`);
  return value;
}

/** Signing up, logging in and inviting must read an email the same way, or a User could not be found again. */
export const emailField = (body: unknown) => textField(body, "email", { max: 254, trim: true });

/** The name of a Board or a List. */
export const nameField = (body: unknown) => textField(body, "name", { max: 100, trim: true });

export const titleField = (body: unknown) => textField(body, "title", { max: 200, trim: true });

/** A Card's description, kept as typed. It may be empty. */
export const descriptionField = (body: unknown) => textField(body, "description", { min: 0, max: 10_000 });

/** Reads a due date: a calendar date such as 2027-03-01, or null for none. Or answers 400. */
export function dueDateField(body: unknown): string | null {
  const value = field(body, "dueDate");
  if (value === null) return null;
  // Date reads 30 February as 2 March, so a real date is one that comes back unchanged. PostgreSQL has no year 0.
  const time = typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && !value.startsWith("0000") ? Date.parse(value) : NaN;
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, "The due date must be a date such as 2027-03-01, or null");
  }
  return value;
}

/** Reads a Card's Assignee: a User's id, or null for none. Or answers 400. */
export function assigneeIdField(body: unknown): number | null {
  const value = field(body, "assigneeId");
  if (value === null) return null;
  if (typeof value !== "number" || !isId(value)) {
    throw new HttpError(400, "The assignee must be a member of the board, or null");
  }
  return value;
}

/** Reads the id of the List to move a Card to, or answers 400. */
export function listIdField(body: unknown): number {
  const value = field(body, "listId");
  if (typeof value !== "number" || !isId(value)) throw new HttpError(400, "Choose a list to move the card to");
  return value;
}

/** A field of a JSON body, whatever its type. Undefined when it is not there. */
export function field(body: unknown, name: string): unknown {
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
}

/** A field that may be left out: read with `read` when it was sent, otherwise undefined. */
export function optional<T>(body: unknown, name: string, read: (body: unknown) => T): T | undefined {
  return field(body, name) === undefined ? undefined : read(body);
}

/** Reads the position to move something to, or answers 400. */
export function positionField(body: unknown): number {
  const value = field(body, "position");
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new HttpError(400, "The position must be a whole number, 0 or more");
  }
  return value;
}
