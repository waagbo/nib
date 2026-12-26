import { useEffect, useState } from 'react';
import type { User } from '../shared/types';
import { api, ApiError, message, onLoggedOut } from './api';
import { BoardPage } from './BoardPage';
import { Link } from './Link';
import { LoadState } from './LoadState';
import { Login } from './Login';
import { Modal } from './Modal';
import { MyBoards } from './MyBoards';
import { leaveFor, setNotice, useNotice, usePath } from './router';
import { confirmLeave } from './unsaved';

export function App() {
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const path = usePath();
  const notice = useNotice();

  const start = () => {
    setError('');
    api<User>('GET', '/me').then(setUser, (failure) =>
      failure instanceof ApiError && failure.status === 401 ? setUser(null) : setError(message(failure)),
    );
  };
  useEffect(() => {
    onLoggedOut(() => setExpired(true));
    start();
  }, []);

  if (user === undefined) return <LoadState error={error} retry={start} />;
  if (user === null) return <Login onUser={setUser} />;

  async function logOut() {
    if (!confirmLeave()) return;
    try {
      await api('POST', '/logout');
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.status === 401)) return setNotice(`Could not log out. ${message(failure)}`);
    }
    setExpired(false);
    setUser(null);
    leaveFor('/');
  }

  function loggedInAgain(next: User) {
    setExpired(false);
    // Someone else must not see, or save, what the person before had on the screen.
    if (next.id !== user!.id) leaveFor('/');
    setUser(next);
  }

  const boardId = path.match(/^\/boards\/(\d+)$/)?.[1];
  return (
    <>
      <header className="top">
        <strong>Taskboard</strong>
        <nav>
          <Link to="/">My boards</Link>
        </nav>
        <span className="who">{user.name}</span>
        <button onClick={logOut}>Log out</button>
      </header>
      {notice && (
        <div className="notice" role="status" aria-label="Notice">
          <p>{notice}</p>
          <button onClick={() => setNotice('')}>Dismiss</button>
        </div>
      )}
      <div key={user.id}>{boardId ? <BoardPage key={boardId} boardId={Number(boardId)} user={user} /> : <MyBoards />}</div>
      {expired && (
        <Modal label="Log in" onClose={() => {}}>
          <Login again onUser={loggedInAgain} />
        </Modal>
      )}
    </>
  );
}
