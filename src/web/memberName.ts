import type { User } from './api.ts';

/** The name of a Member on the screen. The email tells apart Members with the same name. */
export const memberName = (member: User, members: User[]) =>
  members.some((other) => other.id !== member.id && other.name === member.name)
    ? `${member.name} (${member.email})`
    : member.name;
