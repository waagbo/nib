import { useEffect, useRef, useState } from 'react';
import type { FullBoard, User } from '../shared/types.js';
import { ApiError, messageOf, request } from './api.js';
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
      setNotice(`The card was not moved. ${messageOf(caught)}`);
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
      // Without an answer, or with a failure of the server, the change may have been saved.
      const unknown = caught instanceof ApiError && (caught.status === 0 || caught.status >= 500);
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
              onMove={saveMove}
              onAddCard={(listId, title) => add(`/api/lists/${listId}/cards`, { title })}
            >
              <div className="list new-list">
                <AddForm label="New list" button="Add list" onAdd={(name) => add(`/api/boards/${boardId}/lists`, { name })} />
              </div>
            </Lists>
          </>
        )}
      </main>
    </>
  );
}
