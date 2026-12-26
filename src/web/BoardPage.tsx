import { useEffect, useRef, useState } from 'react';
import { api } from './api.ts';
import styles from './BoardPage.module.css';
import { Lists } from './Lists.tsx';
import { moveCard } from './moveCard.ts';
import type { BoardContents } from './types.ts';
import { AddForm, Failure, Loading } from './ui.tsx';
import { useLoad } from './useLoad.ts';

export function BoardPage({ id }: { id: number }) {
  const dragging = useRef(false);
  const unsaved = useRef(0);
  const queue = useRef(Promise.resolve());
  const failure = useRef('');
  const [notice, setNotice] = useState('');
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

  /** Every change reloads the board, also a failed one, so that it shows what was saved. */
  async function change(path: string, body: unknown) {
    try {
      await api('POST', path, body);
      await reload();
    } catch (error) {
      void reload();
      throw error;
    }
  }

  function move(cardId: number, listId: number, position: number) {
    setNotice('');
    const moved = (data: BoardContents) => ({ ...data, lists: moveCard(data.lists, cardId, listId, position) });
    board.show(moved);
    unsaved.current++;
    // One at a time, so that the server gets the moves in the order they were made.
    queue.current = queue.current.then(async () => {
      try {
        await api('POST', `/cards/${cardId}/move`, { listId, position });
        board.confirm(moved);
      } catch (error) {
        failure.current = (error as Error).message;
      }
      if (--unsaved.current > 0) return;
      const failed = failure.current;
      failure.current = '';
      // Should the reload fail too, the board shows only what is known to be saved.
      if (failed) board.revert();
      const reloaded = await reload();
      if (failed) {
        setNotice(`The card may not have moved: ${failed}.${reloaded ? ' The board was reloaded.' : ''}`);
      }
    });
  }

  if (board.error?.status === 404) return <p role="alert">This board does not exist, or you have no access to it.</p>;
  if (!board.data) return board.error ? <Failure error={board.error} retry={reload} /> : <Loading />;

  const { name, members, lists } = board.data;
  return (
    <>
      <h1 className={styles.name}>{name}</h1>
      <p className={styles.members}>Members: {members.map((member) => member.name).join(', ')}</p>
      {notice && <p role="alert">{notice}</p>}
      {board.error && <Failure error={board.error} retry={reload} />}
      {lists.length === 0 && <p>This board has no lists yet. Add the first one, such as “To do”.</p>}
      <Lists
        lists={lists}
        onDragging={(active) => (dragging.current = active)}
        onMove={move}
        onCancel={() => void reload()}
        addCard={(listId, title) => change(`/lists/${listId}/cards`, { title })}
      >
        <div className={styles.newList}>
          <AddForm
            label="New list name"
            button="Add list"
            maxLength={100}
            add={(listName) => change(`/boards/${id}/lists`, { name: listName })}
          />
        </div>
      </Lists>
    </>
  );
}
