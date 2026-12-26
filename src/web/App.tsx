import { useEffect } from 'react';
import type { User } from '../shared/api.js';
import { boardStores, hasUnsavedMoves } from './boardStore.js';
import { hasUnsavedText } from './forms.js';
import { Resource, useResource } from './resource.js';
import { usePath, Link } from './router.js';
import { BoardScreen } from './screens/BoardScreen.js';
import { MyBoards } from './screens/MyBoards.js';
import { SignUp } from './screens/SignUp.js';
import { Failed, Loading } from './states.js';

const me = new Resource<User>('/api/me');

/** Reloading or closing the page would lose what is not saved, so the browser asks first. */
function useWarnBeforeLeaving() {
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (hasUnsavedText() || hasUnsavedMoves()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
}

export function App() {
  useWarnBeforeLeaving();
  const path = usePath();
  const { data: user, failure } = useResource(me);

  if (!user) {
    if (failure?.status === 401) return <SignUp onSignedUp={() => void me.load()} />;
    if (failure) return <Failed message={failure.message} retry={me.load} />;
    return <Loading />;
  }

  const boardId = /^\/boards\/([^/]+)$/.exec(path)?.[1];
  return (
    <>
      <header>
        <Link to="/">My boards</Link> · {user.name}
      </header>
      <main>
        {boardId ? (
          <BoardScreen key={boardId} board={boardStores.get(boardId)} />
        ) : path === '/' ? (
          <MyBoards />
        ) : (
          <p>Page not found.</p>
        )}
      </main>
    </>
  );
}
