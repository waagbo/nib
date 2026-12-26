import type { Board } from '../../shared/api.js';
import { useForm } from '../forms.js';
import { Resource, useResource } from '../resource.js';
import { Link } from '../router.js';
import { Failed, FormError, Loading } from '../states.js';

const boards = new Resource<Board[]>('/api/boards');

export function MyBoards() {
  const { data, failure } = useResource(boards);
  const form = useForm('new-board', ({ name }) =>
    boards.save<Board>('/api/boards', { name }, (all, board) => [...all.filter((b) => b.id !== board.id), board]),
  );

  return (
    <>
      <h1>My boards</h1>
      {failure && <Failed message={failure.message} retry={boards.load} />}
      {!data && !failure && <Loading />}
      {data && (
        <>
          {data.length === 0 && <p>You have no boards yet.</p>}
          <ul>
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
