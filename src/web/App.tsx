import { useCallback, useEffect, useState } from 'react';
import type { User } from '../shared/types';
import { api, ApiError, messageOf, onLoginExpired } from './api';
import styles from './App.module.css';
import { Modal } from './components/Modal';
import { AuthPage, LoginForm } from './pages/AuthPage';
import { BoardPage } from './pages/BoardPage';
import { BoardsPage } from './pages/BoardsPage';
import { navigate, usePath } from './router';

export function App() {
  const [user, setUser] = useState<User | null>();
  const [expired, setExpired] = useState(false);
  /** Goes up after a new login, so that screens load again. */
  const [session, setSession] = useState(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const path = usePath();

  useEffect(() => {
    onLoginExpired(() => setExpired(true));
    api<User>('GET', '/me').then(setUser, (failure) => {
      if (failure instanceof ApiError && failure.status === 401) setUser(null);
      else setError(messageOf(failure));
    });
  }, []);

  // A notice belongs to the list of boards, and is over once the person moves on.
  useEffect(() => {
    if (path !== '/') setNotice('');
  }, [path]);

  const leave = useCallback((message: string) => {
    setNotice(message);
    navigate('/');
  }, []);

  if (user === undefined) {
    return <p className={styles.loading}>{error || 'Loading…'}</p>;
  }

  if (user === null) {
    return (
      <AuthPage
        onLogin={(next) => {
          setExpired(false);
          setUser(next);
        }}
      />
    );
  }

  async function logout() {
    try {
      await api('POST', '/logout');
      setUser(null);
      setNotice('');
      setError('');
      navigate('/');
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  const boardId = /^\/boards\/(\d+)$/.exec(path)?.[1];

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <a
          href="/"
          className={styles.brand}
          onClick={(event) => {
            event.preventDefault();
            setNotice('');
            navigate('/');
          }}
        >
          Taskboard
        </a>
        <span className={styles.user}>{user.name}</span>
        <button onClick={logout}>Log out</button>
      </header>
      {error && (
        <p className={styles.banner} role="alert">
          {error}
        </p>
      )}
      {/* The key drops everything on screen if someone else logs in. */}
      <main className={styles.main} key={user.id}>
        {boardId ? (
          <BoardPage key={boardId} boardId={Number(boardId)} user={user} session={session} onGone={leave} />
        ) : (
          <BoardsPage notice={notice} session={session} />
        )}
      </main>
      {/* On top of the screen, which keeps what was typed. */}
      {expired && (
        <Modal label="Log in again">
          <div className="stack">
            <h2>Log in again</h2>
            <p>Your login has expired. What you typed is still here.</p>
            <LoginForm
              onLogin={(next) => {
                if (next.id !== user.id) navigate('/');
                setUser(next);
                setExpired(false);
                setSession((count) => count + 1);
              }}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
