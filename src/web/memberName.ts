import type { User } from "./api.js";

/** A Member's name, with their email when another Member of the Board has the same name. */
export const memberName = (member: User, members: User[]) =>
  members.some((other) => other.id !== member.id && other.name === member.name) ? `${member.name} (${member.email})` : member.name;
