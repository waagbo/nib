import { useEffect, useState } from 'react';
import styles from './App.module.css';
import { api, whenSessionEnds } from './api.ts';
import { Auth } from './Auth.tsx';
import { BoardPage } from './BoardPage.tsx';
import { Boards } from './Boards.tsx';
import { Link, navigate, usePath } from './router.tsx';
import type { User } from './types.ts';
import { Failure, Loading } from './ui.tsx';
import { useLoad } from './useLoad.ts';

export function App() {
  const path = usePath();
  // null: nobody is logged in.
  const [user, setUser] = useState<User | null>();
  const [logoutError, setLogoutError] = useState('');
  const session = useLoad(() =>
    api<User>('GET', '/me').catch((error) => {
      if (error.status === 401) return null;
      throw error;
    }),
  );

  useEffect(() => whenSessionEnds(() => setUser(null)), []);
  useEffect(() => {
    if (session.data !== undefined) setUser(session.data);
  }, [session.data]);

  if (user === undefined) {
    return (
      <main className={styles.main}>
        {session.error ? <Failure error={session.error} retry={session.reload} /> : <Loading />}
      </main>
    );
  }

  if (user === null) {
    return (
      <Auth
        signingUp={path === '/signup'}
        done={(loggedIn) => {
          setUser(loggedIn);
          if (path === '/login' || path === '/signup') navigate('/');
        }}
      />
    );
  }

  async function logOut() {
    setLogoutError('');
    try {
      await api('POST', '/logout');
      setUser(null);
      navigate('/login');
    } catch (error) {
      setLogoutError((error as Error).message);
    }
  }

  const [, boardId, cardId] = /^\/boards\/(\d+)(?:\/cards\/(\d+))?$/.exec(path) ?? [];

  return (
    <>
      <header className={styles.header}>
        <Link to="/">My boards</Link>
        <span className={styles.user}>{user.name}</span>
        <button type="button" onClick={logOut}>
          Log out
        </button>
        {logoutError && <p role="alert">{logoutError}</p>}
      </header>
      <main className={styles.main}>
        {boardId ? <BoardPage
            key={boardId}
            id={Number(boardId)}
            cardId={cardId === undefined ? undefined : Number(cardId)}
            userId={user.id}
          /> : <Boards />}
      </main>
    </>
  );
}
