import { useState } from 'react';
import { api, report } from './api.js';
import styles from './App.module.css';
import { AuthScreen } from './AuthScreen.js';
import { BoardScreen } from './BoardScreen.js';
import { BoardsScreen } from './BoardsScreen.js';
import { Link, navigate, usePath } from './navigation.js';
import { changesSent } from './useBoard.js';

/** How long logging out waits for changes still to be sent. */
const LOG_OUT_WAIT_MS = 10_000;

export function App() {
  const path = usePath();
  // Set by logging out, and by the first request that answers 401.
  const [signedOut, setSignedOut] = useState(false);
  const [logOutError, setLogOutError] = useState<string>();
  const [loggingOut, setLoggingOut] = useState(false);
  function signOut() {
    setLogOutError(undefined);
    setSignedOut(true);
  }

  async function logOut() {
    setLogOutError(undefined);
    setLoggingOut(true);
    // Once the session is gone, they could not be saved.
    await changesSent(LOG_OUT_WAIT_MS);
    try {
      await api.post('/api/logout');
      // Whoever logs in next starts from their own boards.
      navigate('/');
      signOut();
    } catch (failure) {
      report(failure, signOut, setLogOutError);
    }
    setLoggingOut(false);
  }

  if (signedOut) return <AuthScreen onSignedIn={() => setSignedOut(false)} />;

  const boardId = /^\/boards\/(\d+)$/.exec(path)?.[1];
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <span className={styles.brand}>Taskboard</span>
        <Link to="/" className={styles.nav}>
          My boards
        </Link>
        <button className={styles.logOut} disabled={loggingOut} onClick={logOut}>
          Log out
        </button>
      </header>
      {logOutError && (
        <p role="alert" className={styles.error}>
          {logOutError}
        </p>
      )}
      {boardId ? (
        <BoardScreen key={boardId} boardId={Number(boardId)} onSignedOut={signOut} />
      ) : (
        <BoardsScreen onSignedOut={signOut} />
      )}
    </div>
  );
}
