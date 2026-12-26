import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, ApiError, type User } from './api.ts';
import { AuthScreen } from './AuthScreen.tsx';
import { BoardScreen } from './BoardScreen.tsx';
import { BoardsScreen } from './BoardsScreen.tsx';
import './style.css';

function App() {
  // undefined: not known yet. null: not logged in.
  const [user, setUser] = useState<User | null>();
  const [path, setPath] = useState(location.pathname);
  const [error, setError] = useState('');

  useEffect(() => {
    api<User>('GET', '/me').then(setUser, (e) => {
      setUser(null);
      if (!(e instanceof ApiError && e.status === 401)) setError(e.message);
    });
    const back = () => { setPath(location.pathname); setError(''); };
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);

  const open = useCallback((to: string) => {
    history.pushState(null, '', to);
    setPath(to);
    setError('');
  }, []);

  const onError = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) setUser(null);
    else setError((e as Error).message);
  }, []);

  async function logout() {
    try {
      await api('POST', '/logout');
      open('/');
      setUser(null);
    } catch (e) {
      onError(e);
    }
  }

  if (user === undefined) return null;
  if (!user) return <AuthScreen onLogin={(u) => { setError(''); setUser(u); }} />;

  const boardId = /^\/boards\/(\d+)$/.exec(path)?.[1];
  return (
    <>
      <header>
        <a href="/" onClick={(e) => { e.preventDefault(); open('/'); }}>My boards</a>
        <span>{user.name}</span>
        <button type="button" onClick={logout}>Log out</button>
      </header>
      {error && <p role="alert">{error}</p>}
      {boardId
        ? <BoardScreen key={boardId} id={boardId} user={user} onLeft={() => open('/')} onError={onError} />
        : <BoardsScreen open={open} onError={onError} />}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
