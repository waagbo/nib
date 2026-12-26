/** The most characters each text may have, held to by the API and by the form fields. */
export const MAX_LENGTH = {
  /** Of a user, a board or a list. */
  name: 100,
  title: 200,
  description: 10_000,
  /** The longest address mail can carry, and within what the index holds. */
  email: 254,
} as const;
