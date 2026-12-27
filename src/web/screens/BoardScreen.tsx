import type { BoardContents, List } from '../../shared/api.js';
import { applyMove, type BoardStore } from '../boardStore.js';
import { draftsOfDeletedCards, isChanged, type cardDrafts } from '../cardDrafts.js';
import { useAddForm, useResource, withAdded } from '../resource.js';
import { Link } from '../router.js';
import { Failed, FormError, Loading } from '../states.js';
import { useStore } from '../store.js';
import { CardWindow } from './CardWindow.js';
import { Lists } from './Lists.js';
import { Members } from './Members.js';

export function BoardScreen({ board }: { board: BoardStore }) {
  const { data, failure } = useResource(board.contents);
  const { unsaved, error } = useStore(board.moves);
  const { cardId: openCardId } = useStore(board.openCard);
  const { errors: deletionErrors } = useStore(board.deletions);

  if (failure?.status === 404) {
    return (
      <>
        <p role="alert">{failure.message}</p>
        <Link to="/">Back to My boards</Link>
      </>
    );
  }
  const shown = data && unsaved.reduce(applyMove, data);

  return (
    <>
      {failure && <Failed message={failure.message} retry={board.contents.load} />}
      {!shown && !failure && <Loading />}
      {shown && (
        <>
          <h1>{shown.name}</h1>
          {error && <p role="alert">{error}</p>}
          {Object.entries(deletionErrors).map(
            // The open window says its own.
            ([cardId, message]) => cardId !== openCardId && <FormError key={cardId} message={message} />,
          )}
          {draftsOfDeletedCards(shown).map((draft) => (
            <DeletedCardNotice key={draft.get().cardId} board={board} draft={draft} />
          ))}
          <Members board={board} contents={shown} />
          {shown.lists.length === 0 && <p>No lists yet.</p>}
          <Lists board={board} lists={shown.lists} members={shown.members} />
          <NewList board={board} boardId={shown.id} />
          {openCardId && <CardWindow key={openCardId} board={board} contents={shown} cardId={openCardId} />}
        </>
      )}
    </>
  );
}

/** Text for a card that was deleted while the window was closed, as when a save was on its way. */
function DeletedCardNotice({ board, draft }: { board: BoardStore; draft: ReturnType<typeof cardDrafts.get> }) {
  const state = useStore(draft);
  const { cardId: openCardId } = useStore(board.openCard);
  const { pending } = useStore(board.deletions);
  const { cardId } = state;
  if (state.saving || !isChanged(state) || openCardId === cardId || pending.includes(cardId)) return null;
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
    `new-list:${boardId}`,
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
