export class HttpError extends Error {
  constructor(readonly statusCode: number, message: string) {
    super(message);
  }
}

/** A JSON Schema for a body in which each field is necessary. */
export function body(properties: Record<string, object>) {
  return { body: { type: 'object', required: Object.keys(properties), properties } };
}

/** Text that is not blank. PostgreSQL cannot store the character NUL. */
export function text(maxLength: number) {
  return { type: 'string', maxLength, pattern: '^[^\\u0000]*[^\\s\\u0000][^\\u0000]*$' };
}
