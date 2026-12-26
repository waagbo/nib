import { arrayMove } from '@dnd-kit/sortable';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api.ts';
import styles from './BoardPage.module.css';
import { CardDialog, type CardChanges } from './CardDialog.tsx';
import { Lists } from './Lists.tsx';
import { Members } from './Members.tsx';
import { moveCard } from './moveCard.ts';
import { nameAmong } from './names.ts';
import { NameBar } from './NameBar.tsx';
import { navigate } from './router.tsx';
import type { BoardContents, Card, User } from './types.ts';
import { AddForm, Failure, Loading } from './ui.tsx';
import { useLoad } from './useLoad.ts';

/** What to say when the thing to change turns out to be no longer there. */
interface Missing {
  /** When the board is gone, or closed to the user: what was not done, whatever became of the thing. */
  notDone: string;
  /** When the board is still there. */
  itemGone?: string;
}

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
  // What could not be done, said on the screen of a board that is gone.
  const [notDone, setNotDone] = useState('');
  // Whether the server's last answer for the board was that there is none for this user.
  const boardMissing = useRef(false);
  const board = useLoad(
    () =>
      api<BoardContents>('GET', `/boards/${id}`).then(
        (data) => {
          boardMissing.current = false;
          // The board is there after all, so what was said for its going is over.
          setNotDone('');
          return data;
        },
        (error) => {
          boardMissing.current = error.status === 404;
          throw error;
        },
      ),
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
    let waited, reloaded;
    do {
      waited = queue.current;
      await waited;
      reloaded = await reload();
    } while (waited !== queue.current);
    return reloaded;
  }

  /**
   * Finds out what a "not found" was about, the thing or the whole board, and says so.
   * The server answers the same for both, and for a board the user has been removed from.
   */
  async function explainMissing({ notDone, itemGone }: Missing) {
    const reloaded = await refresh();
    if (boardMissing.current) setNotDone(notDone);
    // Without a reload it is not known what is gone, only what was not done.
    else if (itemGone) setNotice(reloaded ? itemGone : notDone);
  }

  /**
   * Every change reloads the board, also a failed one, so that it shows what was saved.
   * `missing` says what was lost when the thing to change is no longer there: its own place
   * on the screen, which would show the failure, goes away with it.
   */
  async function change(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown, missing?: Missing) {
    setNotice('');
    setNotDone('');
    try {
      await api(method, path, body);
    } catch (error) {
      // Said once the reload has taken the thing away, along with its own message.
      if (missing && error instanceof ApiError && error.status === 404) void explainMissing(missing);
      else void refresh();
      throw error;
    }
    await refresh();
  }

  const removeMember = (member: User) => {
    const name = nameAmong(member, board.data!.members);
    return change('DELETE', `/boards/${id}/members/${member.id}`, undefined, {
      notDone: `${name} was not removed.`,
      itemGone: `${name} was no longer a member of this board.`,
    });
  };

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
    } catch (error) {
      // Before the card says that it is gone: it may be the board that is closed to the user.
      if (error instanceof ApiError && error.status === 404) await refresh();
      throw error;
    } finally {
      // Also after a failure, so that the board shows what was saved.
      void refresh();
    }
  }

  async function deleteCard(deletedId: number, title: string) {
    setNotice('');
    setNotDone('');
    try {
      await api('DELETE', `/cards/${deletedId}`);
      showSaved((card) => (card.id === deletedId ? undefined : card));
    } catch (error) {
      // With the board gone the dialog goes too, unless it holds typed text.
      if (error instanceof ApiError && error.status === 404) {
        await explainMissing({ notDone: `The card “${title}” was not deleted.` });
      }
      throw error;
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
          remove={(title) => deleteCard(cardId, title)}
        />
      )}
    </>
  );

  function content() {
    if (boardGone) {
      return (
        <div role="alert">
          <p>This board does not exist, or you have no access to it.</p>
          {notDone && <p>{notDone}</p>}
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
              change('PATCH', `/boards/${id}`, { name: newName }, { notDone: `The name “${newName}” was not saved.` })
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
            change('POST', `/boards/${id}/members`, { email }, { notDone: `“${email}” was not invited.` })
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
            change('POST', `/lists/${listId}/cards`, { title }, {
              notDone: `The card “${title}” was not added.`,
              itemGone: `The list “${listName(listId)}” no longer exists, so the card “${title}” was not added.`,
            })
          }
          renameList={(listId, newName) =>
            change('PATCH', `/lists/${listId}`, { name: newName }, {
              notDone: `The name “${newName}” was not saved.`,
              itemGone: `The list “${listName(listId)}” no longer exists, so the name “${newName}” was not saved.`,
            })
          }
          deleteList={(listId) =>
            change('DELETE', `/lists/${listId}`, undefined, {
              notDone: `The list “${listName(listId)}” was not deleted.`,
              itemGone: `The list “${listName(listId)}” had already been deleted.`,
            })
          }
        >
          <div className={styles.newList}>
            <AddForm
              label="New list name"
              button="Add list"
              add={(listName) =>
                change('POST', `/boards/${id}/lists`, { name: listName }, {
                  notDone: `The list “${listName}” was not added.`,
                })
              }
            />
          </div>
        </Lists>
      </>
    );
  }
}
