import type { List } from '../../shared/api.js';
import type { boardStores } from '../boardStore.js';
import { applyMove } from '../boardStore.js';
import { useForm } from '../forms.js';
import { useResource } from '../resource.js';
import { Link } from '../router.js';
import { Failed, FormError, Loading } from '../states.js';
import { useStore } from '../store.js';
import { Lists } from './Lists.js';

type BoardStore = ReturnType<typeof boardStores.get>;

export function BoardScreen({ board }: { board: BoardStore }) {
  const { data, failure } = useResource(board.contents);
  const { unsaved, error } = useStore(board.moves);

  if (failure?.status === 404) {
    return (
      <>
        <p role="alert">{failure.message}</p>
        <Link to="/">Back to My boards</Link>
      </>
    );
  }
  const shown = data && unsaved.reduce(applyMove, data);

  return (
    <>
      {failure && <Failed message={failure.message} retry={board.contents.load} />}
      {!shown && !failure && <Loading />}
      {shown && (
        <>
          <h1>{shown.name}</h1>
          {error && <p role="alert">{error}</p>}
          {shown.lists.length === 0 && <p>No lists yet.</p>}
          <Lists board={board} lists={shown.lists} />
          <NewList board={board} boardId={shown.id} />
        </>
      )}
    </>
  );
}

function NewList({ board, boardId }: { board: BoardStore; boardId: string }) {
  const form = useForm(`new-list:${boardId}`, ({ name }) =>
    board.contents.save<List>(`/api/boards/${boardId}/lists`, { name }, (contents, list) => ({
      ...contents,
      lists: [...contents.lists.filter((l) => l.id !== list.id), { ...list, cards: [] }],
    })),
  );
  return (
    <form onSubmit={form.submit}>
      <label>
        List name <input {...form.input('name')} />
      </label>{' '}
      <button disabled={form.saving}>{form.saving ? 'Adding…' : 'Add list'}</button>
      <FormError message={form.error} />
    </form>
  );
}
