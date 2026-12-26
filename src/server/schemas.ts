import { MAX_LENGTH } from '../shared/limits.js';

/** Text with something other than spaces in it, and no NUL, which PostgreSQL cannot store. */
const required = (maxLength: number) =>
  ({ type: 'string', maxLength, pattern: '^[^\\u0000]*[^\\s\\u0000][^\\u0000]*$' }) as const;

export const requiredName = required(MAX_LENGTH.name);
export const requiredTitle = required(MAX_LENGTH.title);

/** Any text without a NUL, which may be empty. */
export const anyText = (maxLength: number) => ({ type: 'string', maxLength, pattern: '^[^\\u0000]*$' }) as const;

export const description = anyText(MAX_LENGTH.description);

/** A date such as `2027-03-01`, or null. PostgreSQL has no year 0. */
export const nullableDate = { type: 'string', nullable: true, format: 'date', pattern: '^(?!0000)' } as const;

/** An id, or null for none. */
export const nullableId = (max: number) => ({ type: 'integer', nullable: true, minimum: 1, maximum: max }) as const;

/** A place in an order, counting from 0. */
export const position = { type: 'integer', minimum: 0 } as const;

/** A JSON object body in which all of `required` must be there, and `optional` may be. */
export function bodyOf(required: Record<string, object>, optional: Record<string, object> = {}) {
  return { body: { type: 'object', required: Object.keys(required), properties: { ...required, ...optional } } };
}
