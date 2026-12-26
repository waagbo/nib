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
  return checkText(text, field, maxLength);
}

/** A text that can be empty and keeps its spaces, but is not too long. */
export function checkText(text: string, field: string, maxLength: number) {
  if ([...text].length > maxLength) {
    throw new HttpError(400, `${field} can have ${maxLength} characters at most`);
  }
  // PostgreSQL cannot store this character in text.
  if (text.includes('\0')) throw new HttpError(400, `${field} contains a character that is not permitted`);
  return text;
}

/**
 * A calendar date such as `2027-03-01`, from the year 0001 to 9999.
 * It does not use `Date`, which reads a date as a time in a time zone.
 */
export function checkDate(value: string, field: string) {
  const [, year = 0, month = 0, day = 0] = (/^(\d{4})-(\d{2})-(\d{2})$/.exec(value) ?? []).map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
  if (year < 1 || day < 1 || day > days) throw new HttpError(400, `${field} must be a date such as 2027-03-01`);
  return value;
}
