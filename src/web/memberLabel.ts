import type { User } from "../shared/types.js";

/** The name, with the email where another member has the same name. */
export const memberLabel = ({ id, name, email }: User, members: User[]) =>
  members.some((other) => other.id !== id && other.name === name) ? `${name} (${email})` : name;
