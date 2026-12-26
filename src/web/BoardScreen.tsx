import { useEffect, useRef, useState } from 'react';
import type { Board, Card, CardFields, FullBoard, List, ListWithCards, User } from '../shared/types.js';
import { ApiError, failureOf, messageOf, outcomeUnknown, request } from './api.js';
import { withCard, withListAt, withListName, withoutCard, withoutList } from './boardChanges.js';
import { CardDialog, type Change } from './CardDialog.js';
import { AddForm, LoadError, Loading } from './components.js';
import { Header, type SignedInProps } from './Header.js';
import { Lists } from './Lists.js';
import { Members } from './Members.js';
import { moveCard, type Move } from './moveCard.js';
import { NameDialog } from './NameDialog.js';
import { navigate } from './navigation.js';
import { useLoad } from './useLoad.js';

/** What is being renamed. */
type RenameTarget = { thing: 'board' } | { thing: 'list'; listId: number };

/** A board or a list that is not found may be gone, or the whole board may be out of reach. */
const listNotFound = (name: string) =>
  `The list “${name}” was not found. It may have been deleted, or you may no longer have access to the board.`;

const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;

interface Props extends SignedInProps {
  boardId: number;
  /** Says something on the screen that the user is on now. */
  tell: (message: string) => void;
}

export function BoardScreen({ boardId, tell, ...session }: Props) {
  const { data: board, error, reload, setData } = useLoad<FullBoard>(`/api/boards/${boardId}`);
  // A move shows at once, on top of what the server last sent.
  const [pending, setPending] = useState<Move>();
  const [notice, setNotice] = useState<string>();
  // The card that is open on top of the board, as it was when it was opened.
  const [opened, setOpened] = useState<Card>();
  // What is being renamed, with its name from when that began.
  const [renaming, setRenaming] = useState<RenameTarget & { initialName: string }>();
  const [changingList, setChangingList] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // False once the user has gone to another screen, while a request of this one still runs.
  const onScreen = useRef(true);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);

  // It was shown and is now not found: the membership has ended since.
  useEffect(() => {
    if (!board || error?.status !== 404) return;
    navigate('/', { replace: true });
    tell(`The board “${board.name}” has been deleted, or you no longer have access to it.`);
  }, [board, error, tell]);

  async function saveMove(move: Move) {
    setPending(move);
    setNotice(undefined);
    try {
      await request('POST', `/api/cards/${move.cardId}/move`, { listId: move.listId, position: move.position });
      setData((current) => current && moveCard(current, move));
    } catch (caught) {
      // The server refuses a move from here only when the list is not on the board any more.
      const list = board?.lists.find((each) => each.id === move.listId);
      const card = board?.lists.flatMap((each) => each.cards).find((each) => each.id === move.cardId);
      if (caught instanceof ApiError && caught.status === 400 && list && card) {
        setNotice(`The card “${card.title}” was not moved. The list “${list.name}” is no longer on this board.`);
      } else {
        setNotice(failureOf('the card', 'moved', caught));
      }
    } finally {
      setPending(undefined);
      void reload();
    }
  }

  /** Runs a create, then shows what the server has, also when the create failed. */
  async function add(path: string, body: object) {
    setNotice(undefined);
    try {
      await request('POST', path, body);
      await reload();
    } catch (caught) {
      void reload();
      throw caught;
    }
  }

  async function removeMember(member: User) {
    const leaving = member.id === session.user.id;
    const named = `the board “${board?.name}”`;
    setNotice(undefined);
    try {
      await request('DELETE', `/api/boards/${boardId}/members/${member.id}`);
    } catch (caught) {
      const unknown = outcomeUnknown(caught);
      let what: string;
      if (leaving) what = unknown ? `It is not known whether you left ${named}.` : `You did not leave ${named}.`;
      else if (unknown) what = `It is not known whether ${member.name} was removed from ${named}.`;
      else what = `${member.name} was not removed from ${named}.`;
      const message = `${what} ${messageOf(caught)}`;
      if (!onScreen.current) return tell(message);
      setNotice(message);
      void reload();
      return;
    }
    if (!onScreen.current) {
      if (leaving) tell(`You have left ${named}.`);
    } else if (leaving) {
      navigate('/');
    } else {
      // Gone from the screen also when the reload fails.
      setData((current) => current && { ...current, members: current.members.filter((each) => each.id !== member.id) });
      await reload();
    }
  }

  async function saveCard(cardId: number, changes: Partial<CardFields>) {
    try {
      const saved = await request<Card>('PATCH', `/api/cards/${cardId}`, changes);
      const { title, description, dueDate, assigneeId } = saved;
      // Shown also when the reload fails. Its place is left to the reload.
      setData((current) => current && withCard(current, cardId, { title, description, dueDate, assigneeId }));
    } finally {
      // Also after a failure, which may mean that the card, or the access to the board, is gone.
      void reload();
    }
  }

  async function deleteCard(cardId: number) {
    try {
      await request('DELETE', `/api/cards/${cardId}`);
      setData((current) => current && withoutCard(current, cardId));
    } finally {
      void reload();
    }
  }

  /** Says it on the board, or on the screen that the user has gone to meanwhile. */
  function report(message: string) {
    if (onScreen.current) setNotice(message);
    else tell(message);
  }

  async function addCard(list: ListWithCards, title: string) {
    try {
      await add(`/api/lists/${list.id}/cards`, { title });
    } catch (caught) {
      // The list may take its field and message with it, so this is said above the board.
      if (isNotFound(caught)) report(`The card “${title}” was not added. ${listNotFound(list.name)}`);
      throw caught;
    }
  }

  async function renameBoard(name: string) {
    try {
      const saved = await request<Board>('PATCH', `/api/boards/${boardId}`, { name });
      setData((current) => current && { ...current, name: saved.name });
    } finally {
      // Also after a failure, to show what the server has.
      void reload();
    }
  }

  async function renameList(listId: number, name: string) {
    try {
      const saved = await request<List>('PATCH', `/api/lists/${listId}`, { name });
      setData((current) => current && withListName(current, listId, saved.name));
    } finally {
      void reload();
    }
  }

  /** Moves or deletes a list. `done` says which, in the message of a failure. */
  async function changeList(list: List, done: 'moved' | 'deleted', work: () => Promise<void>) {
    setNotice(undefined);
    setChangingList(true);
    try {
      await work();
    } catch (caught) {
      report(isNotFound(caught) ? listNotFound(list.name) : failureOf(`the list “${list.name}”`, done, caught));
    } finally {
      // Before the buttons work again, so that the next move starts from what the server has.
      await reload();
      setChangingList(false);
    }
  }

  const moveList = (list: List, position: number) =>
    changeList(list, 'moved', async () => {
      await request('PATCH', `/api/lists/${list.id}`, { position });
      setData((current) => current && withListAt(current, list.id, position));
    });

  /** False when the user answers no. */
  function deleteList(list: List): boolean {
    if (!window.confirm(`Delete the list “${list.name}” and every card on it? This cannot be undone.`)) return false;
    void changeList(list, 'deleted', async () => {
      await request('DELETE', `/api/lists/${list.id}`);
      setData((current) => current && withoutList(current, list.id));
    });
    return true;
  }

  async function deleteBoard(name: string) {
    const question = `Delete the board “${name}” with all its lists and cards, for every member? This cannot be undone.`;
    if (!window.confirm(question)) return;
    setNotice(undefined);
    setDeleting(true);
    try {
      await request('DELETE', `/api/boards/${boardId}`);
    } catch (caught) {
      // Only the owner deletes, and the owner cannot lose access: not found means deleted before.
      if (isNotFound(caught)) {
        if (onScreen.current) navigate('/');
        tell(`The board “${name}” had already been deleted.`);
        return;
      }
      report(failureOf(`the board “${name}”`, 'deleted', caught));
      setDeleting(false);
      // Finds nothing when it is gone after all, which leaves the screen.
      if (onScreen.current) void reload();
      return;
    }
    if (onScreen.current) navigate('/');
    else tell(`The board “${name}” has been deleted.`);
  }

  const shown = board && pending ? moveCard(board, pending) : board;

  /** What the rename dialog needs to know of its target. */
  function renameDialog(target: RenameTarget & { initialName: string }, current: FullBoard) {
    const { thing, initialName } = target;
    return {
      thing,
      initialName,
      name: target.thing === 'board' ? current.name : current.lists.find((list) => list.id === target.listId)?.name,
      onSave: (name: string) => (target.thing === 'board' ? renameBoard(name) : renameList(target.listId, name)),
      describeFailure: (caught: unknown) => failureOf(`the ${thing}`, 'renamed', caught),
      onFailedElsewhere: (caught: unknown, name: string) => report(failureOf(`the ${thing} “${name}”`, 'renamed', caught)),
    };
  }

  return (
    <>
      <Header title={board?.name ?? 'Board'} {...session} />
      <main>
        {notice && (
          <p role="alert" className="error">
            {notice}
          </p>
        )}
        {error && <LoadError message={error.message} onRetry={reload} />}
        {!shown && !error && <Loading />}
        {shown && (
          <>
            {session.user.id === shown.ownerId && (
              <div className="board-actions">
                <button type="button" onClick={() => setRenaming({ thing: 'board', initialName: shown.name })}>
                  Rename board
                </button>
                {/* Not `disabled`, which would take the keyboard focus away. */}
                <button
                  type="button"
                  className="delete"
                  aria-disabled={deleting}
                  onClick={() => !deleting && void deleteBoard(shown.name)}
                >
                  Delete board
                </button>
              </div>
            )}
            <Members
              board={shown}
              user={session.user}
              onAdd={(email) => add(`/api/boards/${boardId}/members`, { email })}
              onRemove={removeMember}
            />
            {shown.lists.length === 0 && <p>No lists yet. Add your first one below.</p>}
            <Lists
              lists={shown.lists}
              saving={pending !== undefined}
              members={shown.members}
              onMove={saveMove}
              onOpen={(card) => {
                setNotice(undefined);
                setOpened(card);
              }}
              onAddCard={addCard}
              changingList={changingList}
              onRenameList={(list) => {
                setNotice(undefined);
                setRenaming({ thing: 'list', listId: list.id, initialName: list.name });
              }}
              onMoveList={(list, position) => void moveList(list, position)}
              onDeleteList={deleteList}
            >
              <div className="list new-list">
                <AddForm label="New list" button="Add list" onAdd={(name) => add(`/api/boards/${boardId}/lists`, { name })} />
              </div>
            </Lists>
          </>
        )}
        {shown && opened && (
          <CardDialog
            key={opened.id}
            opened={opened}
            card={shown.lists.flatMap((list) => list.cards).find((card) => card.id === opened.id)}
            members={shown.members}
            loadError={error?.message}
            onReload={reload}
            onSave={(changes) => saveCard(opened.id, changes)}
            onDelete={() => deleteCard(opened.id)}
            describeFailure={(done, caught) => failureOf('the card', done, caught)}
            onFailedElsewhere={(done, caught, title) => report(failureOf(`the card “${title}”`, done, caught))}
            onAlreadyDeleted={(title) => setNotice(`The card “${title}” had already been deleted.`)}
            onClose={() => setOpened(undefined)}
          />
        )}
        {shown && renaming && (
          <NameDialog
            {...renameDialog(renaming, shown)}
            loadError={error?.message}
            onReload={reload}
            onClose={() => setRenaming(undefined)}
          />
        )}
      </main>
    </>
  );
}
