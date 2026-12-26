import { useEffect, useState } from 'react';
import type { Board } from '../shared/types';
import { api } from './api';
import { InlineForm } from './InlineForm';
import { navigate } from './router';

export function MyBoards() {
  const [boards, setBoards] = useState<Board[]>();
  const load = async () => setBoards(await api<Board[]>('GET', '/boards'));

  useEffect(() => {
    void load();
  }, []);

  if (!boards) return <p className="loading">Loading…</p>;
  return (
    <main className="page">
      <h1>My boards</h1>
      {boards.length === 0 && <p>You have no boards yet. Name one below to create it.</p>}
      <ul className="boards">
        {boards.map((board) => (
          <li key={board.id}>
            <a href={`/boards/${board.id}`} onClick={(event) => (event.preventDefault(), navigate(`/boards/${board.id}`))}>
              {board.name}
            </a>
          </li>
        ))}
      </ul>
      <InlineForm label="New board name" button="Create board" onSubmit={async (name) => (await api('POST', '/boards', { name }), load())} />
    </main>
  );
}
