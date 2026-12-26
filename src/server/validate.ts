import { HttpError } from './errors.js'

export type Body = Record<string, unknown>

const bad = (message: string) => new HttpError(400, message)

export function bodyOf(body: unknown): Body {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw bad('Send a JSON object')
  return body as Body
}

function text(value: unknown, label: string) {
  if (value === undefined || value === null) throw bad(`${label} is required`)
  if (typeof value !== 'string') throw bad(`${label} must be text`)
  // PostgreSQL cannot store it.
  if (value.includes('\0')) throw bad(`${label} has a character that cannot be saved`)
  return value
}

/** Characters, not UTF-16 units, so an emoji counts as one. */
const length = (value: string) => [...value].length

function limited(value: string, label: string, max: number) {
  if (length(value) > max) throw bad(`${label} can have up to ${max.toLocaleString('en')} characters`)
  return value
}

/** A name or a title: trimmed, and not empty. */
export function line(value: unknown, label: string, max = 100) {
  const trimmed = text(value, label).trim()
  if (!trimmed) throw bad(`${label} is required`)
  return limited(trimmed, label, max)
}

export function email(value: unknown) {
  const address = line(value, 'Email', 254)
  if (!/^[^\s@]+@[^\s@]+$/.test(address)) throw bad('That is not an email address')
  return address
}

export function newPassword(value: unknown) {
  const password = text(value, 'Password')
  if (length(password) < 8) throw bad('A password needs at least 8 characters')
  return limited(password, 'A password', 1000)
}

export function givenPassword(value: unknown) {
  return limited(text(value, 'Password'), 'A password', 1000)
}

export function position(value: unknown) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw bad('The position must be a whole number from 0')
  }
  return value
}

function dueDate(value: unknown) {
  if (value === null) return null
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '0001' ? value : ''
  // Date accepts 30 February and makes it 2 March, so it must come back unchanged.
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(date)) {
    throw bad('The due date must be a date such as 2027-03-01')
  }
  return date
}

export const onlyMembers = () => bad('Only a member of the board can be assigned')

function assigneeId(value: unknown) {
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 2147483647) throw onlyMembers()
  return value
}

export type CardFields = {
  title?: string
  description?: string
  dueDate?: string | null
  assigneeId?: number | null
}

/** The card fields that were sent, checked. */
export function cardFields(body: Body): CardFields {
  const fields: CardFields = {}
  if (body.title !== undefined) fields.title = line(body.title, 'Title', 200)
  if (body.description !== undefined) {
    fields.description = limited(text(body.description, 'Description'), 'Description', 10_000)
  }
  if (body.dueDate !== undefined) fields.dueDate = dueDate(body.dueDate)
  if (body.assigneeId !== undefined) fields.assigneeId = assigneeId(body.assigneeId)
  return fields
}
