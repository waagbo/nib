import { useEffect, useState, type FormEvent } from 'react';
import { LIMITS, type Board } from '../../shared/types';
import { api, messageOf } from '../api';
import { navigate } from '../router';
import styles from './BoardsPage.module.css';

export function BoardsPage({ notice, session }: { notice: string; session: number }) {
  const [boards, setBoards] = useState<Board[]>();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setError('');
    api<Board[]>('GET', '/boards').then(setBoards, (failure) => setError(messageOf(failure)));
  }, [session]);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const board = await api<Board>('POST', '/boards', { name });
      navigate(`/boards/${board.id}`);
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  }

  return (
    <div className={`${styles.page} stack`}>
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      <h1>My boards</h1>
      {boards?.length === 0 && <p>You have no boards yet. Make your first one below.</p>}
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
      <form className={styles.create} onSubmit={create}>
        <input
          aria-label="Name of the new board"
          placeholder="Name of the new board"
          value={name}
          maxLength={LIMITS.name}
          onChange={(event) => setName(event.target.value)}
        />
        <button className="primary" disabled={busy}>Create board</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
