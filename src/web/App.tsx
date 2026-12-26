import { useEffect, useState } from 'react';
import type { User } from '../shared/api';
import { api, ApiError, messageOf } from './api';
import { BoardPage } from './BoardPage';
import { BoardsPage } from './BoardsPage';
import { Link, usePath } from './router';
import { SignUpPage } from './SignUpPage';

export function App() {
  /** `undefined` while the app does not know, `null` when nobody is logged in. */
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState('');
  const path = usePath();

  useEffect(() => {
    api<User>('GET', '/api/me').then(setUser, (e) => {
      if (e instanceof ApiError && e.status === 401) setUser(null);
      else setError(messageOf(e));
    });
  }, []);

  if (error) return <p role="alert">{error}</p>;
  if (user === undefined) return null;
  if (user === null) return <SignUpPage onSignUp={setUser} />;

  const boardId = /^\/boards\/(\d+)$/.exec(path)?.[1];
  return (
    <>
      <header>
        <Link to="/">My boards</Link> · {user.name}
      </header>
      {boardId ? <BoardPage key={boardId} boardId={Number(boardId)} /> : <BoardsPage />}
    </>
  );
}
