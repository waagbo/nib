import { Fragment, type ReactNode } from 'react';
import type { BoardContents, List } from '../../shared/api.js';
import { applyListMove, applyMove, type BoardStore } from '../boardStore.js';
import { draftsOfDeletedCards, isChanged, type cardDrafts } from '../cardDrafts.js';
import { formKeys, forms } from '../forms.js';
import { giveUpRename, lostName, renames } from '../renames.js';
import { useAddForm, useResource, withAdded } from '../resource.js';
import { Link } from '../router.js';
import { useOnPhone } from '../phone.js';
import { Failed, FormError, Loading } from '../states.js';
import { me } from '../session.js';
import { useStore } from '../store.js';
import { hasUnsavedOnBoard } from '../unsaved.js';
import { CardWindow } from './CardWindow.js';
import { UnconfirmedRemovals } from './UnconfirmedRemovals.js';
import { Lists } from './Lists.js';
import { Members } from './Members.js';
import { Rename } from './Rename.js';

export function BoardScreen({ board }: { board: BoardStore }) {
  const { data, failure } = useResource(board.contents);
  const { unsaved, error } = useStore(board.moves);
  const { cardId: openCardId } = useStore(board.openCard);
  const { errors: deletionErrors } = useStore(board.deletions);

  const { pending: deletingBoard, errors: boardErrors } = useStore(board.boardDeletion);
  const { pending: reordering, error: reorderError } = useStore(board.reorder);
  const userId = useStore(me).data?.id;
  const deleting = deletingBoard.length > 0;
  const onPhone = useOnPhone();
  const deleteError = boardErrors[board.id] ?? '';

  if (failure?.status === 404) {
    return (
      <>
        <FormError message={deleteError} />
        <p role="alert">{failure.message}</p>
        <Link to="/">Back to My boards</Link>
      </>
    );
  }
  const moved = data && unsaved.reduce(applyMove, data);
  const shown = moved && reordering ? applyListMove(moved, reordering.listId, reordering.position) : moved;

  function deleteBoard(name: string) {
    const andChanges = hasUnsavedOnBoard(board) ? ' Your unsaved changes on it will be lost.' : '';
    if (!window.confirm(`Delete the board “${name}” with all its lists and cards? This cannot be undone.${andChanges}`)) {
      return;
    }
    void board.deleteBoard(name);
  }

  return (
    <>
      {failure && <Failed message={failure.message} retry={board.contents.load} />}
      {!shown && !failure && <Loading />}
      {shown && (
        <>
          <h1>{shown.name}</h1>
          <div className="actions">
            <Rename board={board} name={shown.name} disabled={deleting} />
            {shown.ownerId === userId && (
              <button type="button" disabled={deleting} onClick={() => deleteBoard(shown.name)}>
                {deleting ? 'Deleting…' : 'Delete board'}
              </button>
            )}
          </div>
          <FormError message={deleteError} />
          {/* What is done to a board on its way out would be lost with it. */}
          <div inert={deleting}>
            {error && <p role="alert">{error}</p>}
            <FormError message={reorderError} />
            {Object.entries(deletionErrors).map(
              // The open window says its own.
              ([cardId, message]) => cardId !== openCardId && <FormError key={cardId} message={message} />,
            )}
            {draftsOfDeletedCards(shown).map((draft) => (
              <DeletedCardNotice key={draft.get().cardId} board={board} draft={draft} />
            ))}
            {[...board.knownLists]
              .filter(([listId]) => !shown.lists.some((list) => list.id === listId))
              .map(([listId, name]) => (
                <DeletedListNotice key={listId} board={board} listId={listId} name={name} />
              ))}
            <UnconfirmedRemovals store={board.listDeletions} there={shown.lists} />
            {inOrder(
              onPhone,
              <Members key="members" board={board} contents={shown} />,
              <Fragment key="lists">
                {shown.lists.length === 0 && <p>No lists yet.</p>}
                <Lists board={board} lists={shown.lists} members={shown.members} />
                <NewList board={board} boardId={shown.id} />
              </Fragment>,
            )}
          </div>
          {openCardId && <CardWindow key={openCardId} board={board} contents={shown} cardId={openCardId} />}
        </>
      )}
    </>
  );
}

/**
 * A phone shows the work first. The order changes on the page itself, not only in the look, so that
 * reading and tabbing follow it. The keys let each part keep its state when the window is turned.
 */
const inOrder = (onPhone: boolean, members: ReactNode, lists: ReactNode) =>
  onPhone ? [lists, members] : [members, lists];

/** What was typed for a list that has been deleted, so that it is not lost without a word. */
function DeletedListNotice({ board, listId, name }: { board: BoardStore; listId: string; name: string }) {
  const form = forms.get(formKeys.newCard(listId));
  const { values, saving } = useStore(form);
  const rename = useStore(renames.get(listId));
  const { pending } = useStore(board.listDeletions);
  const title = values.title ?? '';
  const newName = lostName(rename);
  if (saving || rename.saving || pending.includes(listId) || (!title && !newName)) return null;
  return (
    <div role="alert">
      <p>The list “{name}” has been deleted, so what you typed for it was not saved.</p>
      {title && <p>New card: {title}</p>}
      {newName && <p>New name: {newName}</p>}
      <button
        type="button"
        onClick={() => {
          form.set({ values: {}, error: '', attempt: undefined });
          giveUpRename(listId);
        }}
      >
        Discard this text
      </button>
    </div>
  );
}

/** Text for a card that was deleted while the window was closed, as when a save was on its way. */
function DeletedCardNotice({ board, draft }: { board: BoardStore; draft: ReturnType<typeof cardDrafts.get> }) {
  const state = useStore(draft);
  const { cardId: openCardId } = useStore(board.openCard);
  const { pending } = useStore(board.deletions);
  const { cardId } = state;
  if (state.saving || state.checking || !isChanged(state) || openCardId === cardId || pending.includes(cardId)) return null;
  return (
    <div role="alert">
      <p>The card “{state.cardTitle}” has been deleted, so your changes to it were not saved.</p>
      <button type="button" onClick={() => board.openCard.set({ cardId, openedOnListId: undefined })}>
        Show my changes
      </button>
    </div>
  );
}

function NewList({ board, boardId }: { board: BoardStore; boardId: string }) {
  const form = useAddForm<BoardContents, List>(
    formKeys.newList(boardId),
    board.contents,
    `/api/boards/${boardId}/lists`,
    (contents, list) => ({
      ...contents,
      // A list that was saved before may already be here, with its cards.
      lists: withAdded(contents.lists, { cards: [], ...contents.lists.find((l) => l.id === list.id), ...list }),
    }),
  );
  return (
    <form onSubmit={form.submit}>
      <label>
        List name <input {...form.input('name')} />
      </label>{' '}
      <button disabled={form.saving}>{form.saving ? 'Adding…' : 'Add list'}</button>
      <FormError message={form.error} />
    </form>
  );
}
