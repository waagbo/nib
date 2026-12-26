import { useEffect, useState } from 'react';
import { LIMITS, type Board } from '../shared/types';
import { api, messageOf } from './api';
import { navigate } from './router';
import { AddForm, Link } from './ui';

export function BoardsPage() {
  const [boards, setBoards] = useState<Board[]>();
  const [error, setError] = useState('');

  useEffect(() => {
    api<Board[]>('GET', '/boards').then(setBoards, (failure) => setError(messageOf(failure)));
  }, []);

  async function create(name: string) {
    try {
      const board = await api<Board>('POST', '/boards', { name });
      navigate(`/boards/${board.id}`);
      return true;
    } catch (failure) {
      setError(messageOf(failure));
      return false;
    }
  }

  return (
    <main className="boards">
      <h1>My boards</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!boards && !error && <p>Loading…</p>}
      {boards?.length === 0 && <p>You have no boards yet. Make your first one below.</p>}
      <ul className="board-grid">
        {boards?.map((board) => (
          <li key={board.id}>
            <Link to={`/boards/${board.id}`} className="board-tile">
              {board.name}
            </Link>
          </li>
        ))}
      </ul>
      <AddForm label="New board name" button="Create board" maxLength={LIMITS.name} onAdd={create} />
    </main>
  );
}
