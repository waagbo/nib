import { useEffect, useState } from 'react';
import type { User } from '../shared/types';
import { api } from './api';
import { BoardPage } from './BoardPage';
import { Login } from './Login';
import { MyBoards } from './MyBoards';
import { usePath } from './router';

export function App() {
  const [user, setUser] = useState<User | null>();
  const path = usePath();

  useEffect(() => {
    api<User>('GET', '/me').then(setUser, () => setUser(null));
  }, []);

  if (user === undefined) return <p className="loading">Loading…</p>;
  if (user === null) return <Login onUser={setUser} />;
  const boardId = path.match(/^\/boards\/(\d+)$/)?.[1];
  return boardId ? <BoardPage key={boardId} boardId={Number(boardId)} /> : <MyBoards />;
}
