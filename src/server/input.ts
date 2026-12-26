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
  if (length === 0) throw new HttpError(400, `Enter the ${name}`);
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

/** A field of a JSON body, whatever its type. Undefined when it is not there. */
export function field(body: unknown, name: string): unknown {
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
}

/** Reads the position to move something to, or answers 400. */
export function positionField(body: unknown): number {
  const value = field(body, "position");
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new HttpError(400, "The position must be a whole number, 0 or more");
  }
  return value;
}
