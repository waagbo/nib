import { useCallback, useEffect, useState } from 'react';
import type { User } from '../shared/types';
import { ApiError, messageOf, request, setLoggedOutHandler } from './api';
import { AuthScreen } from './components/AuthScreen';
import { BoardScreen } from './components/BoardScreen';
import { BoardsScreen } from './components/BoardsScreen';
import { Avatar } from './components/common';
import { navigate, usePath } from './router';

export function App() {
  // undefined while we do not know yet, null when logged out.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState('');
  const path = usePath();

  const check = useCallback(() => {
    setError('');
    request<User>('GET', '/me').then(setUser, (err) => {
      if (err instanceof ApiError && err.status === 401) setUser(null);
      else setError(messageOf(err));
    });
  }, []);

  useEffect(() => {
    setLoggedOutHandler(() => setUser(null));
    check();
  }, [check]);

  if (error) {
    return (
      <main className="center">
        <p className="error">{error}</p>
        <button className="button" onClick={check}>Try again</button>
      </main>
    );
  }
  if (user === undefined) return <p className="center muted">Loading…</p>;
  if (user === null) return <AuthScreen onLogin={setUser} />;

  const logout = async () => {
    try {
      await request('POST', '/logout');
      navigate('/');
      setUser(null);
    } catch (err) {
      alert(messageOf(err));
    }
  };
  const board = /^\/boards\/(\d+)(?:\/cards\/(\d+))?\/?$/.exec(path);

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => navigate('/')}>Taskboard</button>
        <span className="spacer" />
        <Avatar user={user} />
        <span className="username">{user.name}</span>
        <button className="button ghost" onClick={logout}>Log out</button>
      </header>
      {board ? (
        <BoardScreen
          key={board[1]}
          boardId={Number(board[1])}
          cardId={board[2] ? Number(board[2]) : null}
          user={user}
        />
      ) : (
        <BoardsScreen user={user} />
      )}
    </div>
  );
}
