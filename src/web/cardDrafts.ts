/**
 * What is typed in the card window and not saved yet, one draft for each card. It is kept until it
 * is saved or given up.
 */
import type { BoardContents, Card, CardFields } from '../shared/api.js';
import { RequestFailed, request } from './api.js';
import { boardStores, listOf, type BoardStore } from './boardStore.js';
import { Store, storesByKey } from './store.js';

export type CardField = keyof CardFields;
export type Values = Partial<Record<CardField, string>>;

interface Draft {
  cardId: string;
  boardId: string;
  /** The title of the card when last typed in, to name it by if it is deleted. */
  cardTitle: string;
  /** The date field holds a date typed only in part, which reads as empty. */
  partialDate: boolean;
  /** Such a date was lost when the window went away. */
  lostDate: boolean;
  /** Only the fields that the user has changed, as the form holds them: empty for none. */
  changes: Values;
  saving: boolean;
  saved: boolean;
  error: string;
  /** The card's list is being deleted: until it is known whether the card went too, say nothing. */
  checking?: boolean;
  /** Fields of a save that failed, which the server may hold all the same. */
  unsure: CardField[];
}

const nothingTyped = { changes: {}, saved: false, error: '', unsure: [], partialDate: false, lostDate: false };

export const cardDrafts = storesByKey(
  (cardId) => new Store<Draft>({ cardId, boardId: '', cardTitle: '', saving: false, ...nothingTyped }),
);

export const asTyped = (card: Card, field: CardField) => card[field] ?? '';

export const isChanged = (draft: Draft) => draft.partialDate || Object.keys(draft.changes).length > 0;

export function typeInCard(boardId: string, card: Card, field: CardField, value: string) {
  const draft = cardDrafts.get(card.id);
  const { saving, unsure } = draft.get();
  const changes = { ...draft.get().changes, [field]: value };
  // Back to what is saved: nothing to send. Not while what is saved is in doubt.
  if (value === asTyped(card, field) && !saving && !unsure.includes(field)) delete changes[field];
  draft.set({ boardId, cardTitle: card.title, changes, saved: false, ...(field === 'dueDate' && { lostDate: false }) });
}

export function notePartialDate(boardId: string, card: Card, partialDate: boolean) {
  const draft = cardDrafts.get(card.id);
  if (draft.get().partialDate === partialDate) return;
  draft.set({ boardId, cardTitle: card.title, partialDate, lostDate: false, saved: false });
}

/**
 * The date field is going away, and what was typed into it in part with it. The draft must not be
 * left holding the empty value that such a date reads as.
 */
export function losePartialDate(cardId: string) {
  const draft = cardDrafts.get(cardId);
  if (!draft.get().partialDate) return;
  const { dueDate: _partial, ...changes } = draft.get().changes;
  draft.set({ changes, partialDate: false, lostDate: true });
}

/** Gives up what is typed and not saved. A save under way is left to be answered. */
export function discardDraft(cardId: string) {
  const draft = cardDrafts.get(cardId);
  if (!draft.get().saving) draft.set(nothingTyped);
}

/**
 * Deletes a list and gives up the drafts of the cards that went with it. The screen may be out of
 * date, so the server is asked about each: one that was moved off the list keeps its draft.
 */
export async function deleteListAndDrafts(board: BoardStore, listId: string, name: string, cardIds: string[]) {
  const drafts = cardIds.map((cardId) => cardDrafts.get(cardId));
  drafts.forEach((draft) => draft.set({ checking: true }));
  const deleted = await board.deleteList(listId, name);
  if (deleted) {
    let survived = false;
    await Promise.all(
      cardIds.map(async (cardId) => {
        try {
          await request('GET', `/api/cards/${cardId}`);
          survived = true;
        } catch (error) {
          // Without an answer the text is kept.
          if ((error as RequestFailed).status === 404) discardDraft(cardId);
        }
      }),
    );
    if (survived) void board.contents.load();
  }
  drafts.forEach((draft) => draft.set({ checking: false }));
  return deleted;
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
    const message = failure.needsLogin
      ? 'Not saved, because you were not logged in. Try again.'
      : `${failure.refused ? 'Not saved.' : 'Could not confirm that this was saved.'} ${failure.message}`;
    draft.set({ saving: false, error: message, unsure: failure.refused ? draft.get().unsure : fields });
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
 * Text the user would miss. A board that is gone for this user is out of reach, with its cards: the
 * text is kept, but nobody is asked about it.
 */
export const hasUnsavedCardText = () =>
  cardDrafts.all().some((draft) => {
    const state = draft.get();
    if (!state.boardId || boardStores.get(state.boardId).contents.get().gone) return false;
    return state.saving || isChanged(state);
  });

/** The drafts of cards of this board that are no longer on it. */
export const draftsOfDeletedCards = (contents: BoardContents) =>
  cardDrafts.all().filter((draft) => {
    const { boardId, cardId } = draft.get();
    return boardId === contents.id && !listOf(contents, cardId);
  });
