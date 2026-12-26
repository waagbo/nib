import { useEffect, useState } from 'react';
import { api, type Board } from './api.ts';
import { NewItem } from './NewItem.tsx';

export function BoardsScreen(props: { open: (path: string) => void; onError: (error: unknown) => void }) {
  const [boards, setBoards] = useState<Board[]>();
  const { onError } = props;

  useEffect(() => {
    api<Board[]>('GET', '/boards').then(setBoards, onError);
  }, [onError]);

  async function create(name: string) {
    try {
      const board = await api<Board>('POST', '/boards', { name });
      setBoards((current) => [...(current ?? []), board]);
    } catch (error) {
      onError(error);
      throw error;
    }
  }

  return (
    <main className="boards">
      <h1>My boards</h1>
      <ul>
        {boards?.map((board) => (
          <li key={board.id}>
            <a href={`/boards/${board.id}`} onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              props.open(`/boards/${board.id}`);
            }}>{board.name}</a>
          </li>
        ))}
      </ul>
      <NewItem label="New board" button="Create board" maxLength={100} onAdd={create} />
    </main>
  );
}
