import { useState } from 'react';
import styles from './App.module.css';
import { BoardScreen } from './BoardScreen.js';
import { BoardsScreen } from './BoardsScreen.js';
import { Link, usePath } from './navigation.js';
import { SignUpScreen } from './SignUpScreen.js';

export function App() {
  const path = usePath();
  // Set by the first request that answers 401.
  const [signedOut, setSignedOut] = useState(false);
  const signOut = () => setSignedOut(true);

  if (signedOut) return <SignUpScreen onSignedUp={() => setSignedOut(false)} />;

  const boardId = /^\/boards\/(\d+)$/.exec(path)?.[1];
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <span className={styles.brand}>Taskboard</span>
        <Link to="/" className={styles.nav}>
          My boards
        </Link>
      </header>
      {boardId ? (
        <BoardScreen key={boardId} boardId={Number(boardId)} onSignedOut={signOut} />
      ) : (
        <BoardsScreen onSignedOut={signOut} />
      )}
    </div>
  );
}
