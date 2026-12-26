import { HttpError } from './errors.js';

export function field(body: unknown, name: string): unknown {
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>)[name] : undefined;
}

/** A text the user typed: trimmed, not empty, and storable. */
export function requiredText(body: unknown, name: string, message: string): string {
  const value = field(body, name);
  const text = typeof value === 'string' ? value.trim() : '';
  // PostgreSQL cannot store a NUL character.
  if (!text || text.includes('\0')) throw new HttpError(400, message);
  return text;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);
