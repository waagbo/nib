import { api } from './api.ts';
import styles from './Boards.module.css';
import { Link, navigate } from './router.tsx';
import type { Board } from './types.ts';
import { AddForm, Failure, Loading } from './ui.tsx';
import { useLoad } from './useLoad.ts';

export function Boards() {
  const boards = useLoad(() => api<Board[]>('GET', '/boards'));

  async function create(name: string) {
    try {
      const board = await api<Board>('POST', '/boards', { name });
      navigate(`/boards/${board.id}`);
    } catch (error) {
      // The board may have been made although the answer was lost.
      void boards.reload();
      throw error;
    }
  }

  return (
    <div className={styles.boards}>
      <h1>My boards</h1>
      {boards.error && <Failure error={boards.error} retry={boards.reload} />}
      {!boards.data && !boards.error && <Loading />}
      {boards.data && (
        <>
          {boards.data.length === 0 && <p>You have no boards yet. Make your first one below.</p>}
          <ul>
            {boards.data.map((board) => (
              <li key={board.id}>
                <Link to={`/boards/${board.id}`}>{board.name}</Link>
              </li>
            ))}
          </ul>
          <AddForm label="New board name" button="Create board" maxLength={100} add={create} />
        </>
      )}
    </div>
  );
}
