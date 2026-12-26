import { HttpError } from './errors.js'

export function readBody(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'the request body must be a JSON object')
  }
  return body as Record<string, unknown>
}

export function readString(body: Record<string, unknown>, field: string): string {
  const value = body[field]
  if (typeof value !== 'string') throw new HttpError(400, `${field} is required`)
  // PostgreSQL cannot store a NUL character in text.
  if (value.includes('\0')) throw new HttpError(400, `${field} contains a character that is not allowed`)
  return value
}

/** Limits count characters as a person would, not UTF-16 units. */
export function checkMaxLength(value: string, field: string, maxLength: number) {
  if ([...value].length > maxLength) throw new HttpError(400, `${field} must be at most ${maxLength} characters`)
}

/** Required text such as a name or title: trimmed, not empty, and not too long. */
export function readTrimmed(body: Record<string, unknown>, field: string, maxLength: number): string {
  const value = readString(body, field).trim()
  if (!value) throw new HttpError(400, `${field} must not be empty`)
  checkMaxLength(value, field, maxLength)
  return value
}
