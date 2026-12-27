/** What is typed on a board or on one of its lists and not saved: forms, new names and cards. */
import type { BoardContents } from '../shared/api.js';
import type { BoardStore } from './boardStore.js';
import { cardDrafts, isChanged } from './cardDrafts.js';
import { formKeys, forms } from './forms.js';
import { isRenamed, renames } from './renames.js';

const hasText = (key: string) => Object.values(forms.get(key).get().values).some((value) => value !== '');

export function hasUnsavedOnBoard(board: BoardStore) {
  const contents = board.contents.get().data;
  const listIds = [...board.knownLists.keys()];
  const formsOnIt = [formKeys.newList(board.id), formKeys.invite(board.id), ...listIds.map(formKeys.newCard)];
  return (
    formsOnIt.some(hasText) ||
    [board.id, ...listIds].some((id) => isRenamed(contents, renames.get(id).get())) ||
    cardDrafts.all().some((draft) => draft.get().boardId === board.id && isChanged(draft.get()))
  );
}

/** The cards of the list with changes not saved, or on their way. */
export const unsavedCardsOn = (list: BoardContents['lists'][number]) =>
  list.cards
    .map((card) => card.id)
    .filter((cardId) => {
      const draft = cardDrafts.get(cardId).get();
      return draft.saving || isChanged(draft);
    });

export const hasUnsavedOnList = (board: BoardStore, list: BoardContents['lists'][number]) =>
  unsavedCardsOn(list).length > 0 ||
  hasText(formKeys.newCard(list.id)) ||
  isRenamed(board.contents.get().data, renames.get(list.id).get());
