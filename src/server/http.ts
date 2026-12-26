export class HttpError extends Error {
  constructor(readonly statusCode: number, message: string) {
    super(message);
  }
}

/** A JSON Schema for a body. The fields in `necessary` must be there, and those in `optional` can be. */
export function body(necessary: Record<string, object>, optional: Record<string, object> = {}) {
  return { body: { type: 'object', required: Object.keys(necessary), properties: { ...necessary, ...optional } } };
}

/** Text that is not blank. PostgreSQL cannot store the character NUL. */
export function text(maxLength: number) {
  return { type: 'string', maxLength, pattern: '^[^\\u0000]*[^\\s\\u0000][^\\u0000]*$' };
}

export const email = { type: 'string', maxLength: 254, pattern: '^[^\\s@\\u0000]+@[^\\s@\\u0000]+$' };

/** The largest identifier that the database can hold. */
export const MAX_ID = 2147483647;

/** The Assignee of a Card: the identifier of a User, or null. */
export const assigneeId = { type: 'integer', nullable: true, minimum: 1, maximum: MAX_ID };

/** A description of a Card. It can be empty. */
export const description = { type: 'string', maxLength: 10000, pattern: '^[^\\u0000]*$' };

/** A real date as `YYYY-MM-DD`, or null. PostgreSQL has no year 0. */
export const dueDate = { type: 'string', nullable: true, format: 'date', pattern: '^(?!0000)' };
