import type { User } from './types.ts';

export const nameAndEmail = (user: User) => `${user.name} (${user.email})`;

/** The name alone, unless another of the members has it too. */
export const nameAmong = (user: User, members: User[]) =>
  members.some((other) => other.id !== user.id && other.name === user.name) ? nameAndEmail(user) : user.name;
