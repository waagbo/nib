import { useEffect, useRef, useState } from 'react';
import type { Card, CardFields, FullBoard, User } from '../shared/types.js';
import { ApiError, messageOf, outcomeUnknown, request } from './api.js';
import { CardDialog, type Change } from './CardDialog.js';
import { AddForm, LoadError, Loading } from './components.js';
import { Header, type SignedInProps } from './Header.js';
import { Lists } from './Lists.js';
import { Members } from './Members.js';
import { moveCard, type Move } from './moveCard.js';
import { navigate } from './navigation.js';
import { useLoad } from './useLoad.js';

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
    tell(`You no longer have access to the board “${board.name}”.`);
  }, [board, error, tell]);

  async function saveMove(move: Move) {
    setPending(move);
    setNotice(undefined);
    try {
      await request('POST', `/api/cards/${move.cardId}/move`, { listId: move.listId, position: move.position });
      setData((current) => current && moveCard(current, move));
    } catch (caught) {
      setNotice(failureOf('moved', caught));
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

  /** What to say when a change of a card failed, or a move of it. `name` is left out while the card is open. */
  function failureOf(done: Change | 'moved', caught: unknown, name?: string) {
    const which = name === undefined ? 'the card' : `the card “${name}”`;
    const what = outcomeUnknown(caught)
      ? `It is not known whether ${which} was ${done}.`
      : `${which[0]!.toUpperCase()}${which.slice(1)} was not ${done}.`;
    return `${what} ${messageOf(caught)}`;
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

  /** Reports the failure of a change to a card that is no longer open. */
  function reportElsewhere(done: Change, caught: unknown, name: string) {
    const message = failureOf(done, caught, name);
    if (onScreen.current) setNotice(message);
    else tell(message);
  }

  const shown = board && pending ? moveCard(board, pending) : board;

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
              onAddCard={(listId, title) => add(`/api/lists/${listId}/cards`, { title })}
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
            describeFailure={failureOf}
            onFailedElsewhere={reportElsewhere}
            onAlreadyDeleted={(title) => setNotice(`The card “${title}” had already been deleted.`)}
            onClose={() => setOpened(undefined)}
          />
        )}
      </main>
    </>
  );
}

/** The board with `change` made to one card. */
function withCard(board: FullBoard, cardId: number, change: Partial<Card>): FullBoard {
  const lists = board.lists.map((list) => ({
    ...list,
    cards: list.cards.map((card) => (card.id === cardId ? { ...card, ...change } : card)),
  }));
  return { ...board, lists };
}

function withoutCard(board: FullBoard, cardId: number): FullBoard {
  const lists = board.lists.map((list) => ({ ...list, cards: list.cards.filter((card) => card.id !== cardId) }));
  return { ...board, lists };
}
