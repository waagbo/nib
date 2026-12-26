import { useEffect, useState } from 'react';
import type { User } from '../shared/api';
import { AccountPage } from './AccountPage';
import { api, ApiError, messageOf } from './api';
import { BoardPage } from './BoardPage';
import { BoardsPage } from './BoardsPage';
import { inOrder } from './queue';
import { Link, navigate, usePath } from './router';

export function App() {
  /** `undefined` while the app does not know, `null` when nobody is logged in. */
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState('');
  const [logOutError, setLogOutError] = useState('');
  const path = usePath();

  useEffect(() => {
    api<User>('GET', '/api/me').then(setUser, (e) => {
      if (e instanceof ApiError && e.status === 401) setUser(null);
      else setError(messageOf(e));
    });
  }, []);

  async function logOut() {
    setLogOutError('');
    try {
      // In order, so that the card moves reach the server while the session lives.
      await inOrder(() => api('POST', '/api/logout'));
    } catch (e) {
      // With 401, the session stopped before this. The person is logged out.
      if (!(e instanceof ApiError && e.status === 401)) return setLogOutError(messageOf(e));
    }
    // The next person on this device starts at the front page.
    navigate('/');
    setUser(null);
  }

  if (error) return <p role="alert">{error}</p>;
  if (user === undefined) return null;
  if (user === null) return <AccountPage onLogin={setUser} />;

  const boardId = /^\/boards\/(\d+)$/.exec(path)?.[1];
  return (
    <>
      <header>
        <Link to="/">My boards</Link>
        <span>{user.name}</span>
        <button type="button" onClick={logOut}>
          Log out
        </button>
      </header>
      {logOutError && <p role="alert">{logOutError}</p>}
      {boardId ? <BoardPage key={boardId} boardId={Number(boardId)} user={user} /> : <BoardsPage />}
    </>
  );
}
