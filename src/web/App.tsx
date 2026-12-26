import { useCallback, useEffect, useState } from 'react';
import type { User } from '../shared/api';
import { api, message, RequestError, setSignedOutHandler } from './api';
import styles from './App.module.css';
import { Link, navigate, usePath } from './router';
import { AuthScreen } from './screens/AuthScreen';
import { BoardScreen } from './screens/BoardScreen';
import { BoardsScreen } from './screens/BoardsScreen';

export function App() {
  /** `undefined` until the server has said whether someone is logged in. */
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState('');
  const path = usePath();

  const askWhoIsLoggedIn = useCallback(() => {
    setError('');
    api<User>('GET', '/api/me').then(setUser, (failure) => {
      if (failure instanceof RequestError && failure.status === 401) setUser(null);
      else setError(message(failure));
    });
  }, []);

  useEffect(() => {
    setSignedOutHandler(() => {
      setError('');
      setUser(null);
    });
    askWhoIsLoggedIn();
  }, [askWhoIsLoggedIn]);

  if (user === undefined) {
    return error ? (
      <main>
        <p role="alert">{error}</p>
        <button onClick={askWhoIsLoggedIn}>Try again</button>
      </main>
    ) : null;
  }
  if (user === null) return <AuthScreen onLoggedIn={setUser} />;

  async function logOut() {
    setError('');
    try {
      await api('POST', '/api/logout');
      navigate('/');
      setUser(null);
    } catch (failure) {
      // With the session already over, the signed-out handler has taken over.
      if (!(failure instanceof RequestError && failure.status === 401)) setError(`Could not log out: ${message(failure)}`);
    }
  }

  const boardId = /^\/boards\/([^/]+)$/.exec(path)?.[1];

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <Link to="/">My boards</Link>
        <span className={styles.user}>{user.name}</span>
        <button onClick={logOut}>Log out</button>
      </header>
      {error && <p role="alert">{error}</p>}
      <main className={styles.main}>{boardId ? <BoardScreen key={boardId} boardId={boardId} userId={user.id} /> : <BoardsScreen />}</main>
    </div>
  );
}
