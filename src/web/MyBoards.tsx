import { useEffect, useState } from 'react';
import type { Board } from '../shared/types';
import { api, message } from './api';
import { InlineForm } from './InlineForm';
import { Link } from './Link';
import { LoadState } from './LoadState';

export function MyBoards() {
  const [boards, setBoards] = useState<Board[]>();
  const [error, setError] = useState('');
  const load = async () => {
    setError('');
    try {
      setBoards(await api<Board[]>('GET', '/boards'));
    } catch (failure) {
      setError(message(failure));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (!boards) return <LoadState error={error} retry={load} />;
  return (
    <main className="page">
      <h1>My boards</h1>
      {error && <p role="alert">{error}</p>}
      {boards.length === 0 && <p>You have no boards yet. Name one below to create it.</p>}
      <ul className="boards">
        {boards.map((board) => (
          <li key={board.id}>
            <Link to={`/boards/${board.id}`}>{board.name}</Link>
          </li>
        ))}
      </ul>
      <InlineForm label="New board name" button="Create board" onSubmit={async (name) => (await api('POST', '/boards', { name }), load())} />
    </main>
  );
}
