import { useEffect, useState } from 'react';
import type { Board, CreateBoardBody } from '../../shared/api';
import { AddForm } from '../AddForm';
import { api, message } from '../api';
import { Link, navigate } from '../router';
import styles from './BoardsScreen.module.css';

export function BoardsScreen() {
  const [boards, setBoards] = useState<Board[]>();
  const [error, setError] = useState('');

  useEffect(() => {
    api<Board[]>('GET', '/api/boards').then(setBoards, (failure) => setError(message(failure)));
  }, []);

  return (
    <div className={styles.screen}>
      <h1>My boards</h1>
      {error && <p role="alert">{error}</p>}
      <ul className={styles.boards}>
        {boards?.map((board) => (
          <li key={board.id}>
            <Link to={`/boards/${board.id}`} className={styles.board}>
              {board.name}
            </Link>
          </li>
        ))}
      </ul>
      <AddForm
        label="New board name"
        button="Create board"
        onAdd={async (name) => {
          const board = await api<Board>('POST', '/api/boards', { name } satisfies CreateBoardBody);
          navigate(`/boards/${board.id}`);
        }}
      />
    </div>
  );
}
