import type { User } from "../shared/types.js";

/** The name, and the email where another member has the same name. */
export const memberParts = ({ id, name, email }: User, members: User[]) => ({
  name,
  email: members.some((other) => other.id !== id && other.name === name) ? email : undefined,
});

/** Both in one line of text. */
export function memberLabel(member: User, members: User[]) {
  const { name, email } = memberParts(member, members);
  return email ? `${name} (${email})` : name;
}
