import { useEffect } from 'react';
import type { User } from '../shared/api.js';
import { boardStores, hasUnsavedChanges } from './boardStore.js';
import { hasUnsavedCardText } from './cardDrafts.js';
import { hasUnsavedText } from './forms.js';
import { useResource } from './resource.js';
import { hasUnsavedNames } from './renames.js';
import { usePath, Link } from './router.js';
import { BoardScreen } from './screens/BoardScreen.js';
import { Login } from './screens/Login.js';
import { MyBoards } from './screens/MyBoards.js';
import { SignUp } from './screens/SignUp.js';
import { logOut, me, session } from './session.js';
import { Failed, FormError, Loading } from './states.js';
import { useStore } from './store.js';

const hasUnsaved = () => hasUnsavedText() || hasUnsavedNames() || hasUnsavedCardText() || hasUnsavedChanges();

function logOutAsking() {
  if (hasUnsaved() && !window.confirm('You have unsaved changes. Log out and lose them?')) return;
  void logOut();
}

/** Reloading or closing the page would lose what is not saved, so the browser asks first. */
function useWarnBeforeLeaving() {
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (hasUnsaved()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
}

export function App() {
  useWarnBeforeLeaving();
  const path = usePath();
  const { data: user, failure } = useResource(me);
  const { entry, ended, loggingOut, logoutError } = useStore(session);

  if (!user && failure?.status !== 401) {
    return failure ? <Failed message={failure.message} retry={me.load} /> : <Loading />;
  }
  if (!user || ended) return entry === 'login' ? <Login ended={ended} /> : <SignUp />;

  const boardId = /^\/boards\/([^/]+)$/.exec(path)?.[1];
  return (
    <>
      <header>
        <Link to="/">My boards</Link>
        <span>{user.name}</span>
        <button type="button" disabled={loggingOut} onClick={logOutAsking}>
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
        <FormError message={logoutError} />
      </header>
      {/* What is typed while logging out would be thrown away with the rest. */}
      <main inert={loggingOut}>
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
