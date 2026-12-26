import { useEffect, useState } from 'react';
import type { FullBoard, User } from '../shared/types.js';
import { messageOf, request } from './api.js';
import { AddForm, LoadError, Loading } from './components.js';
import { Header, type SignedInProps } from './Header.js';
import { Lists } from './Lists.js';
import { Members } from './Members.js';
import { moveCard, type Move } from './moveCard.js';
import { navigate } from './navigation.js';
import { useLoad } from './useLoad.js';

interface Props extends SignedInProps {
  boardId: number;
  /** Called when the board that was on the screen is no longer there for this user. */
  onGone: (message: string) => void;
}

export function BoardScreen({ boardId, onGone, ...session }: Props) {
  const { data: board, error, reload, setData } = useLoad<FullBoard>(`/api/boards/${boardId}`);
  // A move shows at once, on top of what the server last sent.
  const [pending, setPending] = useState<Move>();
  const [notice, setNotice] = useState<string>();

  // It was shown and is now not found: the membership has ended since.
  useEffect(() => {
    if (board && error?.status === 404) onGone(`You no longer have access to the board “${board.name}”.`);
  }, [board, error, onGone]);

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
    setNotice(undefined);
    try {
      await request('DELETE', `/api/boards/${boardId}/members/${member.id}`);
      if (leaving) navigate('/');
      else await reload();
    } catch (caught) {
      const what = leaving ? 'You did not leave the board.' : `${member.name} was not removed.`;
      setNotice(`${what} ${messageOf(caught)}`);
      void reload();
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
