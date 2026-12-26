import type { User } from './api.js';

/** The order a board's members are listed in, by the server and on screen alike. */
export const byName = (a: User, b: User) => a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id);
