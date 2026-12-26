import { useCallback, useEffect, useState } from 'react';
import type { User } from '../shared/types.js';
import { ApiError, messageOf, request, whenSessionEnds } from './api.js';
import { BoardScreen } from './BoardScreen.js';
import { BoardsScreen } from './BoardsScreen.js';
import { LoadError, Loading } from './components.js';
import { LoginScreen } from './LoginScreen.js';
import { navigate, usePath } from './navigation.js';

/** `undefined` while unknown; `null` when nobody is logged in. */
type Session = User | null | undefined;

export function App() {
  const [user, setUser] = useState<Session>();
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState<string>();
  const path = usePath();
  // Said once on My boards, about a board the user was sent away from.
  const [notice, setNotice] = useState<string>();

  const leaveBoard = useCallback((message: string) => {
    setNotice(message);
    navigate('/', { replace: true });
  }, []);

  useEffect(() => {
    if (path !== '/') setNotice(undefined);
  }, [path]);

  const check = useCallback(async () => {
    setError(undefined);
    try {
      setUser(await request<User>('GET', '/api/me'));
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) setUser(null);
      else setError(messageOf(caught));
    }
  }, []);

  useEffect(() => {
    whenSessionEnds(() => {
      setUser((current) => {
        if (current) setEnded(true);
        return null;
      });
    });
    void check();
  }, [check]);

  useEffect(() => {
    if (user === null && path !== '/login') navigate('/login', { replace: true });
    if (user && path === '/login') navigate('/', { replace: true });
  }, [user, path]);

  if (error) return <LoadError message={error} onRetry={check} />;
  if (user === undefined) return <Loading />;
  if (user === null) {
    return (
      <LoginScreen
        sessionEnded={ended}
        onLogin={(loggedIn) => {
          setEnded(false);
          setUser(loggedIn);
        }}
      />
    );
  }

  const logOut = async () => {
    await request('POST', '/api/logout');
    setUser(null);
  };
  const boardId = /^\/boards\/(\d+)$/.exec(path)?.[1];

  return boardId ? (
    <BoardScreen key={boardId} boardId={Number(boardId)} user={user} onLogOut={logOut} onGone={leaveBoard} />
  ) : (
    <BoardsScreen user={user} onLogOut={logOut} notice={notice} />
  );
}
