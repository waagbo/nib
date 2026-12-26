/**
 * The named field of a JSON request body, or "" when it is missing or not text.
 * Text with a NUL character counts as not text, since PostgreSQL cannot store it.
 */
export function textField(body: unknown, name: string): string {
  const value = (body as Record<string, unknown> | undefined)?.[name];
  return typeof value === "string" && !value.includes("\0") ? value : "";
}
