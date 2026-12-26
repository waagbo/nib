import { useCallback, useEffect, useState } from 'react';
import { LIMITS, type Board } from '../../shared/types';
import { api, loginExpired, message } from '../api';
import { AddForm } from '../components/AddForm';
import { notify } from '../notice';
import { navigate } from '../router';
import styles from './BoardsPage.module.css';

export function BoardsPage({ expired }: { expired: boolean }) {
  const [boards, setBoards] = useState<Board[]>();

  const load = useCallback(() => {
    api<Board[]>('GET', '/boards').then(setBoards, (error) => {
      if (!loginExpired(error)) notify(message(error));
    });
  }, []);
  // Again once an expired login is renewed.
  useEffect(() => {
    if (!expired) load();
  }, [expired, load]);

  const create = async (name: string) => {
    try {
      const board = await api<Board>('POST', '/boards', { name });
      navigate(`/boards/${board.id}`);
      return true;
    } catch (error) {
      if (!loginExpired(error)) notify(message(error));
      load();
      return false;
    }
  };

  return (
    <main className={styles.page}>
      <h1>My boards</h1>
      <AddForm label="Name of the new board" button="Create board" maxLength={LIMITS.name} onAdd={create} />
      {boards?.length === 0 && <p>You have no boards yet. Create one to get started.</p>}
      <ul className={styles.boards}>
        {boards?.map((board) => (
          <li key={board.id}>
            <a
              href={`/boards/${board.id}`}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                navigate(`/boards/${board.id}`);
              }}
            >
              {board.name}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
