import { arrayMove } from '@dnd-kit/sortable';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api.ts';
import styles from './BoardPage.module.css';
import { CardDialog, type CardChanges } from './CardDialog.tsx';
import { Lists } from './Lists.tsx';
import { Members } from './Members.tsx';
import { moveCard } from './moveCard.ts';
import { NameBar } from './NameBar.tsx';
import { navigate } from './router.tsx';
import type { BoardContents, Card, User } from './types.ts';
import { AddForm, Failure, Loading } from './ui.tsx';
import { useLoad } from './useLoad.ts';

/** The board with `change` made to its cards; a card that it gives nothing for is taken off. */
const changeCards = (data: BoardContents, change: (card: Card) => Card | undefined): BoardContents => ({
  ...data,
  lists: data.lists.map((list) => ({ ...list, cards: list.cards.flatMap((card) => change(card) ?? []) })),
});

interface Props {
  id: number;
  /** The card that is open on top of the board. */
  cardId?: number;
  userId: number;
}

export function BoardPage({ id, cardId, userId }: Props) {
  const dragging = useRef(false);
  const unsaved = useRef(0);
  const queue = useRef(Promise.resolve());
  const failure = useRef<{ what: 'card' | 'list'; message: string }>(undefined);
  const [notice, setNotice] = useState('');
  // What could not be saved, said when it turns out that the board itself is gone.
  const [lost, setLost] = useState('');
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
    setLost('');
    try {
      await api(method, path, body);
    } catch (error) {
      const lost = error instanceof ApiError && error.status === 404 ? gone : undefined;
      if (lost) setLost(lost);
      // Said once the reload has taken the thing away, along with its own message.
      void refresh().then(() => lost && setNotice(lost));
      throw error;
    }
    await refresh();
  }

  /** A change made by the board's own forms, which go away with the board. */
  async function changeBoard(method: 'POST' | 'PATCH', path: string, body: unknown, notSaved: string) {
    try {
      await change(method, path, body);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) setLost(notSaved);
      throw error;
    }
  }

  const removeMember = (member: User) =>
    change('DELETE', `/boards/${id}/members/${member.id}`, undefined, `${member.name} was no longer a member of this board.`);

  async function leaveBoard() {
    try {
      await api('DELETE', `/boards/${id}/members/${userId}`);
      navigate('/');
    } catch (error) {
      void reload();
      throw error;
    }
  }

  /** What the server has saved shows at once, and the reload that follows confirms it. */
  function showSaved(change: (card: Card) => Card | undefined) {
    board.confirm((data) => changeCards(data, change));
    board.show((data) => changeCards(data, change));
  }

  async function saveCard(savedId: number, changes: CardChanges) {
    setNotice('');
    try {
      const { title, description, dueDate, assigneeId } = await api<Card>('PATCH', `/cards/${savedId}`, changes);
      showSaved((card) => (card.id === savedId ? { ...card, title, description, dueDate, assigneeId } : card));
    } finally {
      // Also after a failure, so that the board shows what was saved.
      void refresh();
    }
  }

  async function deleteCard(deletedId: number) {
    setNotice('');
    try {
      await api('DELETE', `/cards/${deletedId}`);
      showSaved((card) => (card.id === deletedId ? undefined : card));
    } finally {
      void refresh();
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

  const boardGone = board.error?.status === 404;
  const card = boardGone ? undefined : board.data?.lists.flatMap((list) => list.cards).find((c) => c.id === cardId);
  // The card stays in one place in the tree, so that what was typed survives whatever happens to the board.
  return (
    <>
      {content()}
      {cardId !== undefined && board.data && (
        <CardDialog
          key={cardId}
          userId={userId}
          boardId={id}
          cardId={cardId}
          card={card}
          members={board.data.members}
          boardGone={boardGone}
          save={(changes) => saveCard(cardId, changes)}
          remove={() => deleteCard(cardId)}
        />
      )}
    </>
  );

  function content() {
    if (boardGone) {
      return (
        <div role="alert">
          <p>This board does not exist, or you have no access to it.</p>
          {lost && <p>{lost}</p>}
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
            rename={(newName) =>
              changeBoard('PATCH', `/boards/${id}`, { name: newName }, `The name “${newName}” was not saved.`)
            }
            remove={deleteBoard}
          >
            {heading}
          </NameBar>
        ) : (
          heading
        )}
        <Members
          boardName={name}
          members={members}
          ownerId={ownerId}
          userId={userId}
          invite={(email) =>
            changeBoard('POST', `/boards/${id}/members`, { email }, `“${email}” was not invited.`)
          }
          remove={removeMember}
          leave={leaveBoard}
        />
        {notice && <p role="alert">{notice}</p>}
        {board.error && <Failure error={board.error} retry={reload} />}
        {lists.length === 0 && <p>This board has no lists yet. Add the first one, such as “To do”.</p>}
        <Lists
          lists={lists}
          members={members}
          onDragging={(active) => (dragging.current = active)}
          onMove={move}
          onMoveList={moveList}
          onCancel={() => void reload()}
          openCard={(openedId) => navigate(`/boards/${id}/cards/${openedId}`, { opened: true })}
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
              add={(listName) =>
                change('POST', `/boards/${id}/lists`, { name: listName }, `The list “${listName}” was not added.`)
              }
            />
          </div>
        </Lists>
      </>
    );
  }
}
