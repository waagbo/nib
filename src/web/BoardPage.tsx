import { arrayMove } from '@dnd-kit/sortable';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api.ts';
import styles from './BoardPage.module.css';
import { Lists } from './Lists.tsx';
import { moveCard } from './moveCard.ts';
import { NameBar } from './NameBar.tsx';
import { navigate } from './router.tsx';
import type { BoardContents } from './types.ts';
import { AddForm, Failure, Loading } from './ui.tsx';
import { useLoad } from './useLoad.ts';

export function BoardPage({ id, userId }: { id: number; userId: number }) {
  const dragging = useRef(false);
  const unsaved = useRef(0);
  const queue = useRef(Promise.resolve());
  const failure = useRef<{ what: 'card' | 'list'; message: string }>(undefined);
  const [notice, setNotice] = useState('');
  // A new name for the board that could not be saved.
  const [lostName, setLostName] = useState('');
  const board = useLoad(
    () => api<BoardContents>('GET', `/boards/${id}`),
    // The last move to be saved reloads the board, and so does the end of a drag.
    () => dragging.current || unsaved.current > 0,
  );
  const { reload } = board;

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === 'visible') void reload();
    };
    document.addEventListener('visibilitychange', onReturn);
    return () => document.removeEventListener('visibilitychange', onReturn);
  }, [reload]);

  /**
   * Reloads the board, and returns only when it shows what was saved up to now: while a
   * change of order is being saved, a reload is dropped.
   */
  async function refresh() {
    let waited;
    do {
      waited = queue.current;
      await waited;
      await reload();
    } while (waited !== queue.current);
  }

  /**
   * Every change reloads the board, also a failed one, so that it shows what was saved.
   * `gone` says what was lost when the thing to change is no longer there: its own place
   * on the screen, which would show the failure, goes away with it.
   */
  async function change(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown, gone?: string) {
    setNotice('');
    try {
      await api(method, path, body);
    } catch (error) {
      const lost = error instanceof ApiError && error.status === 404 ? gone : undefined;
      // Said once the reload has taken the thing away, along with its own message.
      void refresh().then(() => lost && setNotice(lost));
      throw error;
    }
    await refresh();
  }

  async function renameBoard(name: string) {
    setLostName('');
    try {
      await change('PATCH', `/boards/${id}`, { name });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) setLostName(name);
      throw error;
    }
  }

  /** A change of order shows at once, and is saved after those made before it. */
  function reorder(what: 'card' | 'list', moved: (data: BoardContents) => BoardContents, save: () => Promise<unknown>) {
    setNotice('');
    board.show(moved);
    unsaved.current++;
    // One at a time, so that the server gets the moves in the order they were made.
    queue.current = queue.current.then(async () => {
      try {
        await save();
        board.confirm(moved);
      } catch (error) {
        failure.current = { what, message: (error as Error).message };
      }
      if (--unsaved.current > 0) return;
      const failed = failure.current;
      failure.current = undefined;
      // Should the reload fail too, the board shows only what is known to be saved.
      if (failed) board.revert();
      const reloaded = await reload();
      if (failed) {
        setNotice(`The ${failed.what} may not have moved: ${failed.message}.${reloaded ? ' The board was reloaded.' : ''}`);
      }
    });
  }

  const move = (cardId: number, listId: number, position: number) =>
    reorder(
      'card',
      (data) => ({ ...data, lists: moveCard(data.lists, cardId, listId, position) }),
      () => api('POST', `/cards/${cardId}/move`, { listId, position }),
    );

  const moveList = (listId: number, position: number) =>
    reorder(
      'list',
      (data) => {
        const from = data.lists.findIndex((list) => list.id === listId);
        return from < 0 ? data : { ...data, lists: arrayMove(data.lists, from, position) };
      },
      () => api('PATCH', `/lists/${listId}`, { position }),
    );

  async function deleteBoard() {
    try {
      await api('DELETE', `/boards/${id}`);
      navigate('/');
    } catch (error) {
      void reload();
      throw error;
    }
  }

  if (board.error?.status === 404) {
    return (
      <div role="alert">
        <p>This board does not exist, or you have no access to it.</p>
        {lostName && <p>The name “{lostName}” was not saved.</p>}
      </div>
    );
  }
  if (!board.data) return board.error ? <Failure error={board.error} retry={reload} /> : <Loading />;

  const { name, ownerId, members, lists } = board.data;
  const heading = <h1 className={styles.name}>{name}</h1>;
  const listName = (listId: number) => lists.find((list) => list.id === listId)?.name;
  return (
    <>
      {ownerId === userId ? (
        <NameBar
          what="board"
          name={name}
          question={`Delete the board “${name}” with all its lists and cards? This cannot be undone.`}
          rename={renameBoard}
          remove={deleteBoard}
        >
          {heading}
        </NameBar>
      ) : (
        heading
      )}
      <p className={styles.members}>Members: {members.map((member) => member.name).join(', ')}</p>
      {notice && <p role="alert">{notice}</p>}
      {board.error && <Failure error={board.error} retry={reload} />}
      {lists.length === 0 && <p>This board has no lists yet. Add the first one, such as “To do”.</p>}
      <Lists
        lists={lists}
        onDragging={(active) => (dragging.current = active)}
        onMove={move}
        onMoveList={moveList}
        onCancel={() => void reload()}
        addCard={(listId, title) =>
          change(
            'POST',
            `/lists/${listId}/cards`,
            { title },
            `The list “${listName(listId)}” no longer exists, so the card “${title}” was not added.`,
          )
        }
        renameList={(listId, newName) =>
          change(
            'PATCH',
            `/lists/${listId}`,
            { name: newName },
            `The list “${listName(listId)}” no longer exists, so the name “${newName}” was not saved.`,
          )
        }
        deleteList={(listId) =>
          change('DELETE', `/lists/${listId}`, undefined, `The list “${listName(listId)}” had already been deleted.`)
        }
      >
        <div className={styles.newList}>
          <AddForm
            label="New list name"
            button="Add list"
            add={(listName) => change('POST', `/boards/${id}/lists`, { name: listName })}
          />
        </div>
      </Lists>
    </>
  );
}
