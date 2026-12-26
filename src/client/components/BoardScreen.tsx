import { useState } from 'react';
import { LIMITS, type User } from '../../shared/types';
import { request } from '../api';
import { navigate } from '../router';
import { useBoard } from '../useBoard';
import { CardModal } from './CardModal';
import { Avatar, EditableName, Modal } from './common';
import { Lists } from './Lists';
import { Members } from './Members';

export function BoardScreen({ boardId, cardId, user }: { boardId: number; cardId: number | null; user: User }) {
  const state = useBoard(boardId);
  const { board, error, missing, mutate } = state;
  const [showMembers, setShowMembers] = useState(false);
  const closeCard = () => navigate(`/boards/${boardId}`, { replace: true });

  if (missing) {
    return (
      <main className="page">
        <h1>Board not found</h1>
        <p>It may have been deleted, or you are no longer a member.</p>
        <button className="button primary" onClick={() => navigate('/')}>Back to my boards</button>
      </main>
    );
  }
  if (!board) {
    return (
      <main className="page">
        {error ? (
          <p className="error" role="alert">
            {error} <button className="link" onClick={state.reload}>Try again</button>
          </p>
        ) : (
          <p className="muted">Loading…</p>
        )}
      </main>
    );
  }

  const owner = board.ownerId === user.id;
  const list = board.lists.find((l) => l.cards.some((c) => c.id === cardId));
  const card = list?.cards.find((c) => c.id === cardId);

  const deleteBoard = async () => {
    if (!confirm(`Delete the board "${board.name}" with all its lists and cards? This cannot be undone.`)) return;
    let deleted = false;
    await mutate(async () => {
      await request('DELETE', `/boards/${boardId}`);
      deleted = true;
    });
    if (deleted) navigate('/');
  };

  return (
    <main className="board">
      <div className="board-bar">
        <button className="button ghost" aria-label="Back to my boards" onClick={() => navigate('/')}>←</button>
        <h1>
          <EditableName
            value={board.name}
            label="board name"
            maxLength={LIMITS.boardName}
            onSave={(name) =>
              mutate(() => request('PATCH', `/boards/${boardId}`, { name }), (b) => ({ ...b, name }))
            }
          />
        </h1>
        <span className="spacer" />
        <button className="members-button" onClick={() => setShowMembers(true)} aria-label="Members">
          {board.members.slice(0, 5).map((member) => <Avatar key={member.id} user={member} />)}
          {board.members.length > 5 && <span>+{board.members.length - 5}</span>}
          <span>Members</span>
        </button>
        {owner && <button className="button ghost danger" onClick={deleteBoard}>Delete board</button>}
      </div>
      {error && <p className="error banner" role="alert">{error}</p>}
      <Lists state={{ ...state, board }} />
      {showMembers && (
        <Members board={board} user={user} mutate={mutate} onClose={() => setShowMembers(false)} />
      )}
      {cardId !== null &&
        (card && list ? (
          <CardModal
            key={card.id}
            card={card}
            listName={list.name}
            members={board.members}
            mutate={mutate}
            error={error}
            onClose={closeCard}
          />
        ) : (
          <Modal title="Card not found" onClose={closeCard}>
            <p>This card is no longer on the board.</p>
          </Modal>
        ))}
    </main>
  );
}
