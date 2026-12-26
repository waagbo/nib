import { useEffect, useState } from 'react';
import type { User } from '../shared/types';
import { api, ApiError, messageOf, whenSessionLost } from './api';
import { AuthPage } from './AuthPage';
import { BoardPage } from './BoardPage';
import { BoardsPage } from './BoardsPage';
import { navigate, usePath } from './router';
import { Avatar, Link } from './ui';

export function App() {
  // undefined while we ask the server, null when no one is logged in.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [failure, setFailure] = useState('');
  const path = usePath();

  useEffect(() => {
    whenSessionLost(() => setUser(null));
    api<User>('GET', '/me').then(setUser, (error) => {
      if (error instanceof ApiError && error.status === 401) setUser(null);
      else setFailure(messageOf(error));
    });
  }, []);

  if (failure) return <p className="notice error">{failure}. Reload the page to try again.</p>;
  if (user === undefined) return <p className="notice">Loading…</p>;
  if (user === null) return <AuthPage onLogin={setUser} />;

  async function logOut() {
    try {
      await api('POST', '/logout');
    } catch (error) {
      window.alert(messageOf(error));
      return;
    }
    navigate('/');
    setUser(null);
  }

  const [, boardId, cardId] = /^\/boards\/(\d+)(?:\/cards\/(\d+))?$/.exec(path) ?? [];
  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">
          Taskboard
        </Link>
        <span className="me">
          <Avatar user={user} /> <span className="me-name">{user.name}</span>
        </span>
        <button type="button" onClick={logOut}>
          Log out
        </button>
      </header>
      {boardId ? (
        <BoardPage key={boardId} user={user} boardId={Number(boardId)} cardId={cardId ? Number(cardId) : null} />
      ) : (
        <BoardsPage />
      )}
    </>
  );
}
