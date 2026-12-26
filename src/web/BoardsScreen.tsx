import type { Board } from '../shared/types.js';
import { request } from './api.js';
import { AddForm, Link, LoadError, Loading } from './components.js';
import { Header, type SignedInProps } from './Header.js';
import { useLoad } from './useLoad.js';

export function BoardsScreen({ notice, ...session }: SignedInProps & { notice?: string }) {
  const { data: boards, error, reload, setData } = useLoad<Board[]>('/api/boards');

  async function create(name: string) {
    try {
      const board = await request<Board>('POST', '/api/boards', { name });
      setData((current) => current && [...current, board]);
    } finally {
      // Also after a failure: a request that got no answer may have been saved.
      void reload();
    }
  }

  return (
    <>
      <Header title="My boards" {...session} />
      <main>
        {notice && (
          <p role="alert" className="notice">
            {notice}
          </p>
        )}
        {error && <LoadError message={error.message} onRetry={reload} />}
        {!boards && !error && <Loading />}
        {boards && (
          <>
            {boards.length === 0 && <p>No boards yet. Make your first one below.</p>}
            <ul className="boards">
              {boards.map((board) => (
                <li key={board.id}>
                  <Link to={`/boards/${board.id}`}>{board.name}</Link>
                </li>
              ))}
            </ul>
            <AddForm label="New board" button="Create board" onAdd={create} />
          </>
        )}
      </main>
    </>
  );
}
