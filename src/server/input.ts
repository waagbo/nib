import { HttpError } from './errors.js';

/** A schema for a body whose named fields are all necessary strings. */
export function stringBody(...fields: string[]) {
  return {
    type: 'object',
    required: fields,
    properties: Object.fromEntries(fields.map((field) => [field, { type: 'string' }])),
  };
}

/** A name, title or email: not empty after a trim, and not too long. */
export function cleanText(value: string, field: string, maxLength: number) {
  const text = value.trim();
  if (text === '') throw new HttpError(400, `${field} cannot be empty`);
  if ([...text].length > maxLength) {
    throw new HttpError(400, `${field} can have ${maxLength} characters at most`);
  }
  // PostgreSQL cannot store this character in text.
  if (text.includes('\0')) throw new HttpError(400, `${field} contains a character that is not permitted`);
  return text;
}
