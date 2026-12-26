import { useEffect, useState } from 'react';
import { MAX_LENGTH } from '../shared/limits.js';
import type { Board } from '../shared/types.js';
import { AddForm } from './AddForm.js';
import { api, report } from './api.js';
import styles from './BoardsScreen.module.css';
import { Link, navigate } from './navigation.js';

export function BoardsScreen({ onSignedOut }: { onSignedOut: () => void }) {
  const [boards, setBoards] = useState<Board[]>();
  // What went wrong last, and whether it was loading the boards, which can be tried again.
  const [error, setError] = useState<{ message: string; loading: boolean }>();

  const fail = (failure: unknown, loading = false) =>
    report(failure, onSignedOut, (message) => setError({ message, loading }));

  function load() {
    setError(undefined);
    api.get<Board[]>('/api/boards').then(setBoards, (failure) => fail(failure, true));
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
          {error.message}
          {error.loading && (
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
            <AddForm label="Board name" button="Create board" maxLength={MAX_LENGTH.name} onAdd={create} />
          </div>
        </>
      )}
    </main>
  );
}
