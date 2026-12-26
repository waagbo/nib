import { HttpError } from "./errors.js";

/**
 * Reads a text field of a JSON body, or answers 400. Lengths are counted in characters,
 * after trimming when `trim` is set.
 */
export function textField(
  body: unknown,
  field: string,
  { min = 1, max, trim = false }: { min?: number; max: number; trim?: boolean },
): string {
  const raw = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[field] : undefined;
  if (typeof raw !== "string") throw new HttpError(400, `Enter the ${field}`);
  const value = trim ? raw.trim() : raw;
  const length = [...value].length;
  if (length === 0) throw new HttpError(400, `Enter the ${field}`);
  if (length < min) throw new HttpError(400, `The ${field} must be at least ${min} characters`);
  if (length > max) throw new HttpError(400, `The ${field} can be at most ${max} characters`);
  // PostgreSQL cannot store this character in text.
  if (value.includes("\0")) throw new HttpError(400, `The ${field} has a character that is not allowed`);
  return value;
}

/** Signing up, logging in and inviting must read an email the same way, or a User could not be found again. */
export const emailField = (body: unknown) => textField(body, "email", { max: 254, trim: true });
