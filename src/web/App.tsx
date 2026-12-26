import { useCallback, useEffect, useState } from 'react';
import type { User } from '../shared/types';
import { api, ApiError, message, whenLoginExpires } from './api';
import styles from './App.module.css';
import { AuthForm } from './components/AuthForm';
import { Modal } from './components/Modal';
import { Notice, notify } from './notice';
import { BoardPage } from './pages/BoardPage';
import { BoardsPage } from './pages/BoardsPage';
import { navigate, usePath } from './router';

export function App() {
  // undefined while the server has not said yet, null when nobody is logged in.
  const [user, setUser] = useState<User | null>();
  const [expired, setExpired] = useState(false);
  const [problem, setProblem] = useState('');
  const path = usePath();

  const start = useCallback(() => {
    setProblem('');
    api<User>('GET', '/me').then(setUser, (error) => {
      if (error instanceof ApiError && error.status === 401) setUser(null);
      else setProblem(message(error));
    });
  }, []);
  useEffect(start, [start]);

  useEffect(() => {
    // Before anyone is logged in, 401 is no news.
    whenLoginExpires(() => setExpired(Boolean(user)));
  }, [user]);

  const loggedIn = (next: User) => {
    // Someone else's screen, and unsaved text, must not carry over.
    if (user && next.id !== user.id) navigate('/', { force: true });
    setUser(next);
    setExpired(false);
  };

  const logOut = async () => {
    try {
      await api('POST', '/logout');
    } catch (error) {
      return notify(message(error));
    }
    navigate('/');
    setUser(null);
  };

  const boardId = /^\/boards\/(\d+)$/.exec(path)?.[1];

  return (
    <>
      <Notice />
      {problem ? (
        <main className={styles.center}>
          <p>{problem}</p>
          <button type="button" onClick={start}>
            Try again
          </button>
        </main>
      ) : user === undefined ? null : user === null ? (
        <main className={styles.center}>
          <AuthForm onDone={loggedIn} />
        </main>
      ) : (
        <div className={styles.app} key={user.id}>
          <header className={styles.header}>
            <a
              href="/"
              className={styles.brand}
              onClick={(event) => {
                event.preventDefault();
                navigate('/');
              }}
            >
              Taskboard
            </a>
            <span className={styles.who}>{user.name}</span>
            <button type="button" className={styles.logOut} onClick={logOut}>
              Log out
            </button>
          </header>
          {boardId ? (
            <BoardPage key={boardId} boardId={Number(boardId)} user={user} expired={expired} />
          ) : (
            <BoardsPage expired={expired} />
          )}
        </div>
      )}
      {user && expired && (
        // Opens above whatever is on screen, which stays as it was.
        <Modal label="Log in again">
          <p>Your login has expired. Log in again to carry on where you were.</p>
          <AuthForm onDone={loggedIn} email={user.email} loginOnly />
        </Modal>
      )}
    </>
  );
}
