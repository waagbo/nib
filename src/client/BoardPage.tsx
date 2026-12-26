import { useState } from 'react';
import type { BoardDetail, User } from '../shared/types';
import { api } from './api';
import { CardDialog } from './CardDialog';
import { findCard } from './logic';
import { Lists } from './Lists';
import { Members } from './Members';
import { navigate } from './router';
import { useBoard } from './useBoard';
import { Avatar, EditableName, Link } from './ui';

export function BoardPage({ user, boardId, cardId }: { user: User; boardId: number; cardId: number | null }) {
  const { board, gone, error, change, dismissError } = useBoard(boardId);
  const [showMembers, setShowMembers] = useState(false);

  if (gone) {
    return (
      <p className="notice">
        This board does not exist, or you are not a member of it. <Link to="/">Back to my boards</Link>
      </p>
    );
  }
  if (!board) return <p className="notice">{error || 'Loading…'}</p>;

  const open = cardId === null ? undefined : findCard(board.lists, cardId);
  const rename = (name: string) =>
    change(
      () => api('PATCH', `/boards/${board.id}`, { name }),
      (current: BoardDetail) => ({ ...current, name }),
    );

  async function remove() {
    if (!window.confirm(`Delete the board "${board!.name}" with all its lists and cards?`)) return;
    if (await change(() => api('DELETE', `/boards/${board!.id}`))) navigate('/', { replace: true });
  }

  return (
    <main className="board-page">
      <div className="board-bar">
        <h1>
          <EditableName name={board.name} label="board" onSave={rename} />
        </h1>
        <button type="button" className="members-button" onClick={() => setShowMembers(true)}>
          {board.members.slice(0, 4).map((member) => (
            <Avatar key={member.id} user={member} />
          ))}
          <span>Members ({board.members.length})</span>
        </button>
        {board.ownerId === user.id && (
          <button type="button" className="danger" onClick={remove}>
            Delete board
          </button>
        )}
      </div>
      {error && (
        <p className="error banner" role="alert">
          {error} <button type="button" onClick={dismissError}>Dismiss</button>
        </p>
      )}
      <Lists board={board} change={change} onOpen={(id) => navigate(`/boards/${board.id}/cards/${id}`)} />
      {open && (
        <CardDialog
          key={open.card.id}
          card={open.card}
          listName={open.list.name}
          members={board.members}
          change={change}
          error={error}
          onClose={() => navigate(`/boards/${board.id}`)}
        />
      )}
      {showMembers && (
        <Members board={board} user={user} change={change} error={error} onClose={() => setShowMembers(false)} />
      )}
    </main>
  );
}
