import { LIMITS } from '../shared/api.js'
import { HttpError } from './errors.js'
import { isId } from './ids.js'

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

/** A place in an ordering, counted from 0. It may be past the end. */
export function readPosition(body: Record<string, unknown>): number {
  const value = body.position
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new HttpError(400, 'position must be a whole number, 0 or more')
  }
  return value
}

/** The id of the List to move to. Whether it is on the Board is for the caller to check. */
export function readListId(body: Record<string, unknown>): number {
  const value = body.listId
  if (typeof value !== 'number' || !isId(String(value))) throw notOnBoard()
  return value
}

export const notOnBoard = () => new HttpError(400, 'that list is not on this board, or has been deleted')

/** May be empty, and is kept as written. */
export function readDescription(body: Record<string, unknown>): string {
  const value = readString(body, 'description')
  checkMaxLength(value, 'description', LIMITS.description)
  return value
}

/** A calendar date such as `2027-03-01`, or null for none. */
export function readDueDate(body: Record<string, unknown>): string | null {
  const value = body.dueDate
  if (value === null) return null
  // Only a real date in this form reads back as itself. PostgreSQL has no year 0.
  const time = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value) : NaN
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value || value.startsWith('0000')) {
    throw new HttpError(400, 'dueDate must be a date such as 2027-03-01, or null')
  }
  return value as string
}

/** A User's id, or null for none. Whether that User is a Member is for the caller to check. */
export function readAssigneeId(body: Record<string, unknown>): number | null {
  const value = body.assigneeId
  if (value === null) return null
  if (typeof value !== 'number' || !isId(String(value))) throw notAMember()
  return value
}

export const notAMember = () => new HttpError(400, 'assigneeId must be a member of the board, or null')
