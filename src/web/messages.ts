/** What a form says when its save fails. */
export const saveFailure = (message: string, maybeSaved: boolean) =>
  maybeSaved ? `It may have been saved. Check before you try again. ${message}` : `Not saved: ${message}`;

/** What is said of text for a thing that is gone, such as `The list "Done"`. */
export const noLongerExists = (what: string, typed: string[]) =>
  `${what} can no longer be found, so this was not saved: ${typed.map((text) => `"${text.trim()}"`).join(", ")}`;
