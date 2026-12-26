/*
 * A description that is not saved yet, kept so that it is still there after the session
 * has expired and the same user has logged in again. It is kept for that user only, in
 * this tab only, and goes when the tab is closed.
 */

const key = (userId: number, cardId: number) => `taskboard:draft:${userId}:${cardId}`;

// A browser may refuse to store anything; the card must work all the same.

export function readDraft(userId: number, cardId: number) {
  try {
    return sessionStorage.getItem(key(userId, cardId)) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Keeps the text, or forgets it when there is none. */
export function keepDraft(userId: number, cardId: number, text: string | undefined) {
  try {
    if (text === undefined) sessionStorage.removeItem(key(userId, cardId));
    else sessionStorage.setItem(key(userId, cardId), text);
  } catch {
    // Kept on the screen only.
  }
}
