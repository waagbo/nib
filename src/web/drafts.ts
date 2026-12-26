/*
 * The fields of a card that are not saved yet, kept so that they are still there after the
 * session has expired and the same user has logged in again. Kept for that user only, in
 * this tab only, and gone when the tab is closed.
 */

const FIELDS = ['title', 'description', 'dueDate', 'assigneeId'] as const;

/** Fields as they are typed or chosen; an empty due date or assignee is none. */
export type Draft = Partial<Record<(typeof FIELDS)[number], string>>;

const key = (userId: number, cardId: number) => `taskboard:draft:${userId}:${cardId}`;

// A browser may refuse to store anything; the card must work all the same.

export function readDraft(userId: number, cardId: number): Draft {
  try {
    const kept = JSON.parse(sessionStorage.getItem(key(userId, cardId)) ?? '{}');
    return Object.fromEntries(FIELDS.flatMap((field) => (typeof kept[field] === 'string' ? [[field, kept[field]]] : [])));
  } catch {
    return {};
  }
}

/** Keeps the fields, or forgets the draft when there are none. */
export function keepDraft(userId: number, cardId: number, draft: Draft) {
  try {
    if (Object.keys(draft).length === 0) sessionStorage.removeItem(key(userId, cardId));
    else sessionStorage.setItem(key(userId, cardId), JSON.stringify(draft));
  } catch {
    // Kept on the screen only.
  }
}
