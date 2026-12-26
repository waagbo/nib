import { useCallback, useEffect, useState } from 'react';
import type { Board } from '../shared/api';
import { AddForm } from './AddForm';
import { api, messageOf } from './api';
import styles from './BoardsPage.module.css';
import { Link } from './router';

export function BoardsPage() {
  const [boards, setBoards] = useState<Board[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => setBoards(await api<Board[]>('GET', '/api/boards')), []);
  useEffect(() => {
    load().catch((e) => setError(messageOf(e)));
  }, [load]);

  return (
    <main className={styles.page}>
      <h1>My boards</h1>
      {error && <p role="alert">{error}</p>}
      <ul className={styles.boards}>
        {boards.map((board) => (
          <li key={board.id}>
            <Link to={`/boards/${board.id}`}>{board.name}</Link>
          </li>
        ))}
      </ul>
      <AddForm
        label="Board name"
        button="Create board"
        onAdd={async (name) => {
          await api('POST', '/api/boards', { name });
          await load();
        }}
      />
    </main>
  );
}
