/**
 * The named field of a JSON request body, or "" when it is missing or not text.
 * Text with a NUL character counts as not text, since PostgreSQL cannot store it.
 */
export function textField(body: unknown, name: string): string {
  const value = (body as Record<string, unknown> | undefined)?.[name];
  return typeof value === "string" && !value.includes("\0") ? value : "";
}

/** The password as typed, or "" when it is missing or not text. It is only ever hashed, so any character will do. */
export function passwordField(body: unknown): string {
  const value = (body as Record<string, unknown> | undefined)?.password;
  return typeof value === "string" ? value : "";
}

/**
 * The id in a request's address, or null when it cannot be one.
 * A query for a null id finds nothing, so it needs no separate check.
 */
export function idParam(value: unknown): number | null {
  const id = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : null;
  // The largest value an integer column holds.
  return id !== null && id <= 2147483647 ? id : null;
}
