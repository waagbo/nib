/**
 * New names of boards and lists that are not saved yet, one draft for each. It is kept until it is
 * saved or given up, also when its form is not on the screen.
 */
import type { Board, BoardContents, List } from '../shared/api.js';
import { RequestFailed } from './api.js';
import { boardStores, type BoardStore } from './boardStore.js';
import { resourceAt } from './resource.js';
import { Store, storesByKey } from './store.js';

interface Rename {
  boardId: string;
  /** Not set when it is the board that is renamed. */
  listId?: string;
  /** The name as it was when the typing began, for when the list is gone. */
  name: string;
  /** Set while the form is open. */
  typed?: string;
  saving: boolean;
  error: string;
}

/** Keyed by the id of the board or the list. */
export const renames = storesByKey(() => new Store<Rename>({ boardId: '', name: '', saving: false, error: '' }));

export const startRename = (boardId: string, listId: string | undefined, name: string) =>
  renames.get(listId ?? boardId).set({ boardId, listId, name, typed: name, error: '' });

export const giveUpRename = (id: string) => {
  if (!renames.get(id).get().saving) renames.get(id).set({ typed: undefined, error: '' });
};

/** The name that the board or list has now. */
const currentName = (contents: BoardContents | undefined, { listId, name }: Rename) =>
  (listId ? contents?.lists.find((list) => list.id === listId)?.name : contents?.name) ?? name;

export const isRenamed = (contents: BoardContents | undefined, rename: Rename) =>
  rename.typed !== undefined && rename.typed.trim() !== currentName(contents, rename);

export async function saveName(board: BoardStore, id: string) {
  const draft = renames.get(id);
  const { typed: sent, saving, error, listId } = draft.get();
  if (saving || sent === undefined) return;
  // Nothing to send. After a failure the server may hold another name than the one shown.
  if (!error && !isRenamed(board.contents.get().data, draft.get())) return draft.set({ typed: undefined });
  draft.set({ saving: true, error: '' });
  try {
    if (listId) {
      await board.contents.change<List>('PATCH', `/api/lists/${listId}`, { name: sent }, (contents, answer) => ({
        ...contents,
        // Only the name is taken from the answer: a reorder may be newer.
        lists: contents.lists.map((list) => (list.id === listId ? { ...list, name: answer.name } : list)),
      }));
    } else {
      await board.contents.change<Board>('PATCH', `/api/boards/${id}`, { name: sent }, (contents, answer) => {
        resourceAt<Board[]>('/api/boards').update((all) =>
          all.map((each) => (each.id === id ? { ...each, name: answer.name } : each)),
        );
        return { ...contents, name: answer.name };
      });
    }
  } catch (caught) {
    const failure = caught as RequestFailed;
    const refused = failure.status >= 400 && failure.status < 500;
    const message = failure.needsLogin
      ? 'Not saved, because you were not logged in. Try again.'
      : `${refused ? 'Not saved.' : 'Could not confirm that this was saved.'} ${failure.message}`;
    draft.set({ saving: false, error: message });
    return;
  }
  // Keep what was typed since.
  draft.set({ saving: false, ...(draft.get().typed === sent && { typed: undefined }) });
}

/** A new name the user would miss. A board that is gone for this user is out of reach. */
export const hasUnsavedNames = () =>
  renames.all().some((draft) => {
    const rename = draft.get();
    if (rename.typed === undefined) return false;
    const contents = boardStores.get(rename.boardId).contents.get();
    return !contents.gone && (rename.saving || isRenamed(contents.data, rename));
  });
