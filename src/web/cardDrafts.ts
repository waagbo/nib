/**
 * What is typed in the card window and not saved yet, one draft for each card. It is kept until it
 * is saved or given up.
 */
import type { BoardContents, Card } from '../shared/api.js';
import { RequestFailed } from './api.js';
import { boardStores, type BoardStore } from './boardStore.js';
import { Store, storesByKey } from './store.js';

export type CardField = 'title' | 'description' | 'dueDate' | 'assigneeId';
export type Values = Partial<Record<CardField, string>>;

interface Draft {
  cardId: string;
  boardId: string;
  /** Only the fields that the user has changed, as the form holds them: empty for none. */
  changes: Values;
  saving: boolean;
  saved: boolean;
  error: string;
  /** Fields of a save that failed, which the server may hold all the same. */
  unsure: CardField[];
}

export const cardDrafts = storesByKey(
  (cardId) =>
    new Store<Draft>({ cardId, boardId: '', changes: {}, saving: false, saved: false, error: '', unsure: [] }),
);

export const asTyped = (card: Card, field: CardField) => card[field] ?? '';

export const isChanged = (draft: Draft) => Object.keys(draft.changes).length > 0;

export function typeInCard(boardId: string, card: Card, field: CardField, value: string) {
  const draft = cardDrafts.get(card.id);
  const { saving, unsure } = draft.get();
  const changes = { ...draft.get().changes, [field]: value };
  // Back to what is saved: nothing to send. Not while what is saved is in doubt.
  if (value === asTyped(card, field) && !saving && !unsure.includes(field)) delete changes[field];
  draft.set({ boardId, changes, saved: false });
}

/** Gives up what is typed and not saved. A save under way is left to be answered. */
export function discardDraft(cardId: string) {
  const draft = cardDrafts.get(cardId);
  if (!draft.get().saving) draft.set({ changes: {}, saved: false, error: '', unsure: [] });
}

/** Sends the changed fields, and no others. */
export async function saveCard(board: BoardStore, cardId: string) {
  const draft = cardDrafts.get(cardId);
  const sent = draft.get().changes;
  const fields = Object.keys(sent) as CardField[];
  if (draft.get().saving || !fields.length) return;
  draft.set({ saving: true, saved: false, error: '' });
  const body = Object.fromEntries(
    fields.map((field) => [field, (field === 'dueDate' || field === 'assigneeId') && !sent[field] ? null : sent[field]]),
  );
  let elsewhere = false;
  try {
    await board.contents.change<Card>('PATCH', `/api/cards/${cardId}`, body, (contents, answer) => {
      const saved = Object.fromEntries(fields.map((field) => [field, answer[field]]));
      // Only what was sent is taken from the answer: a move or another save may be newer.
      return withCards(contents, (card, listId) => {
        if (card.id !== cardId) return card;
        elsewhere = listId !== answer.listId;
        return { ...card, ...saved };
      });
    });
  } catch (error) {
    const failure = error as RequestFailed;
    const refused = failure.status >= 400 && failure.status < 500;
    const message = failure.needsLogin
      ? 'Not saved, because you were not logged in. Try again.'
      : `${refused ? 'Not saved.' : 'Could not confirm that this was saved.'} ${failure.message}`;
    draft.set({ saving: false, error: message, unsure: refused ? draft.get().unsure : fields });
    return;
  }
  // Keep what was typed since.
  const changes = { ...draft.get().changes };
  for (const field of fields) if (changes[field] === sent[field]) delete changes[field];
  draft.set({ saving: false, saved: true, changes, unsure: [] });
  if (elsewhere) void board.contents.load();
}

function withCards(contents: BoardContents, change: (card: Card, listId: string) => Card): BoardContents {
  return {
    ...contents,
    lists: contents.lists.map((list) => ({ ...list, cards: list.cards.map((card) => change(card, list.id)) })),
  };
}

/**
 * Text the user would miss. A card that is known to be gone, with its window closed, is out of
 * reach: its text is kept, but nobody is asked about it.
 */
export const hasUnsavedCardText = () =>
  boardStores.all().some((board) => {
    const { data, gone } = board.contents.get();
    const open = board.window.get().cardId;
    return cardDrafts.all().some((draft) => {
      const state = draft.get();
      const { cardId } = state;
      if (state.boardId !== board.id || gone || !(state.saving || isChanged(state))) return false;
      return open === cardId || !data || data.lists.some((list) => list.cards.some((card) => card.id === cardId));
    });
  });
