import type { User } from '../shared/api'

/** What to call each Member where only a name shows: with the email too, when two share a name. */
export function memberNames(members: User[]): Map<number, string> {
  const shared = (name: string) => members.filter((member) => member.name === name).length > 1
  return new Map(members.map(({ id, name, email }) => [id, shared(name) ? `${name} (${email})` : name]))
}
