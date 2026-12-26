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

/** A calendar date as YYYY-MM-DD, or null for none. It stays text, so no timezone can shift it. */
export function dueDate(value: unknown) {
  if (value === null) return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith("0000")) {
    const parsed = new Date(`${value}T00:00:00Z`);
    // A day the month doesn't have is either refused or rolls over into the next one.
    if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value)) return value;
  }
  throw new HttpError(400, "Due date must be a date such as 2027-03-01, or null");
}

export const assigneeNotAMember = () => new HttpError(400, "The Assignee must be a Member of this board");

/** A Card's Assignee as a User id, or null for none. Whether they are a Member is for the caller to check. */
export function assignee(value: unknown) {
  if (value === null) return null;
  // Ids are PostgreSQL integers, so nothing else can name a Member.
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 2 ** 31 - 1) throw assigneeNotAMember();
  return value;
}

/** The List a Card is to move to, as an id. Whether it is on the Card's Board is for the caller to check. */
export function destination(value: unknown) {
  // Ids are PostgreSQL integers, so nothing else can name a List.
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 2 ** 31 - 1) {
    throw new HttpError(400, "Say which list to move the card to");
  }
  return value;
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
