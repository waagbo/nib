import { HttpError } from "./errors.js";

/** The request body's fields. A missing or non-object body has none. */
export function fields(body: unknown): Record<string, unknown> {
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
}

// PostgreSQL text can't hold a null character.
export const isStorable = (value: string) => !value.includes("\u0000");

function storable(value: string, label: string) {
  if (!isStorable(value)) throw new HttpError(400, `${label} contains a character that isn't allowed`);
  return value;
}

/** A name or title: not blank, at most 200 characters. */
export function requiredText(value: unknown, label: string) {
  if (typeof value !== "string" || !value.trim()) throw new HttpError(400, `${label} can't be blank`);
  // Spread counts characters as the database does, not UTF-16 units.
  if ([...value].length > 200) throw new HttpError(400, `${label} can be at most 200 characters`);
  return storable(value, label);
}

/** A Card's description: plain text, at most 10,000 characters. */
export function description(value: unknown) {
  if (typeof value !== "string") throw new HttpError(400, "Description must be text");
  if ([...value].length > 10_000) throw new HttpError(400, "Description can be at most 10,000 characters");
  return storable(value, "Description");
}

/** A place in an order, counting from 0. It may be past the end. */
export function position(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new HttpError(400, "Position must be a whole number, 0 or more");
  }
  return value;
}

export function email(value: unknown) {
  const address = requiredText(value, "Email").trim();
  if (!address.includes("@")) throw new HttpError(400, "Enter a valid email address");
  return address;
}

export function newPassword(value: unknown) {
  if (typeof value !== "string" || [...value].length < 8) {
    throw new HttpError(400, "Password must be at least 8 characters");
  }
  return value;
}
