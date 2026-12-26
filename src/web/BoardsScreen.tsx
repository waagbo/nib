import { useEffect, useState } from 'react';
import type { Board } from '../shared/types.js';
import { AddForm } from './AddForm.js';
import { api, report } from './api.js';
import styles from './BoardsScreen.module.css';
import { Link, navigate } from './navigation.js';

export function BoardsScreen({ onSignedOut }: { onSignedOut: () => void }) {
  const [boards, setBoards] = useState<Board[]>();
  const [error, setError] = useState<string>();

  const [loadFailed, setLoadFailed] = useState(false);

  const fail = (failure: unknown) => report(failure, onSignedOut, setError);

  function load() {
    setError(undefined);
    setLoadFailed(false);
    api.get<Board[]>('/api/boards').then(setBoards, (failure) => {
      setLoadFailed(true);
      fail(failure);
    });
  }

  useEffect(load, []);

  async function create(name: string) {
    try {
      const board = await api.post<Board>('/api/boards', { name });
      navigate(`/boards/${board.id}`);
      return true;
    } catch (failure) {
      fail(failure);
      return false;
    }
  }

  return (
    <main className={styles.screen}>
      <h1>My boards</h1>
      {error && (
        <div role="alert">
          {error}
          {loadFailed && (
            <>
              {' '}
              — your boards could not be loaded. <button onClick={load}>Try again</button>
            </>
          )}
        </div>
      )}
      {boards && (
        <>
          {boards.length === 0 && <p>You have no boards yet. Name one to get started.</p>}
          <ul className={styles.boards}>
            {boards.map((board) => (
              <li key={board.id}>
                <Link to={`/boards/${board.id}`} className={styles.board}>
                  {board.name}
                </Link>
              </li>
            ))}
          </ul>
          <div className={styles.create}>
            <AddForm label="Board name" button="Create board" onAdd={create} />
          </div>
        </>
      )}
    </main>
  );
}
