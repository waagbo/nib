import type { User } from "./api";

/** A Member's name, with their email when another Member has the same name. */
export const memberName = (member: User, members: User[]) =>
  members.some((other) => other.id !== member.id && other.name === member.name)
    ? `${member.name} (${member.email})`
    : member.name;
