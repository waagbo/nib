import { useState } from 'react';
import type { FullBoard } from '../shared/types.js';
import { messageOf, request } from './api.js';
import { AddForm, LoadError, Loading } from './components.js';
import { Header, type SignedInProps } from './Header.js';
import { Lists } from './Lists.js';
import { moveCard, type Move } from './moveCard.js';
import { useLoad } from './useLoad.js';

export function BoardScreen({ boardId, ...session }: SignedInProps & { boardId: number }) {
  const { data: board, error, reload, setData } = useLoad<FullBoard>(`/api/boards/${boardId}`);
  // A move shows at once, on top of what the server last sent.
  const [pending, setPending] = useState<Move>();
  const [notice, setNotice] = useState<string>();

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
