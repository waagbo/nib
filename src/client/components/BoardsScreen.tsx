import { useCallback, useEffect, useState } from 'react';
import { LIMITS, type Board, type User } from '../../shared/types';
import { messageOf, request } from '../api';
import { navigate } from '../router';
import { AddForm } from './common';

export function BoardsScreen({ user }: { user: User }) {
  const [boards, setBoards] = useState<Board[]>();
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    request<Board[]>('GET', '/boards').then(setBoards, (err) => setError(messageOf(err)));
  }, []);
  useEffect(load, [load]);

  const create = async (name: string) => {
    try {
      const board = await request<Board>('POST', '/boards', { name });
      navigate(`/boards/${board.id}`);
      return true;
    } catch (err) {
      setError(messageOf(err));
      return false;
    }
  };

  return (
    <main className="page">
      <h1>My boards</h1>
      {error && (
        <p className="error" role="alert">
          {error} <button className="link" onClick={load}>Reload</button>
        </p>
      )}
      {!boards && !error && <p className="muted">Loading…</p>}
      {boards && (
        <>
          {boards.length === 0 && <p className="muted">You have no boards yet. Make your first one below.</p>}
          <ul className="boards">
            {boards.map((board) => (
              <li key={board.id}>
                <a
                  href={`/boards/${board.id}`}
                  onClick={(event) => {
                    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                    event.preventDefault();
                    navigate(`/boards/${board.id}`);
                  }}
                >
                  <strong>{board.name}</strong>
                  <span>{board.ownerId === user.id ? 'Owned by you' : 'Shared with you'}</span>
                </a>
              </li>
            ))}
            <li className="new-board">
              <AddForm label="Name of the new board" button="Create board" maxLength={LIMITS.boardName} onAdd={create} />
            </li>
          </ul>
        </>
      )}
    </main>
  );
}
