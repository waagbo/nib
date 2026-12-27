import type { Board } from '../../shared/api.js';
import { resourceAt, useAddForm, useResource, withAdded } from '../resource.js';
import { Link } from '../router.js';
import { Failed, FormError, Loading } from '../states.js';

export function MyBoards() {
  const boards = resourceAt<Board[]>('/api/boards');
  const { data, failure } = useResource(boards);
  const form = useAddForm<Board[], Board>('new-board', boards, '/api/boards', withAdded);

  return (
    <>
      <h1>My boards</h1>
      {failure && <Failed message={failure.message} retry={boards.load} />}
      {!data && !failure && <Loading />}
      {data && (
        <>
          {data.length === 0 && <p>You have no boards yet.</p>}
          <ul className="boards">
            {data.map((board) => (
              <li key={board.id}>
                <Link to={`/boards/${board.id}`}>{board.name}</Link>
              </li>
            ))}
          </ul>
          <form onSubmit={form.submit}>
            <label>
              Board name <input {...form.input('name')} />
            </label>{' '}
            <button disabled={form.saving}>{form.saving ? 'Creating…' : 'Create board'}</button>
            <FormError message={form.error} />
          </form>
        </>
      )}
    </>
  );
}
