import { Link } from "../router.js";
import { AddForm } from "../AddForm.js";
import { Failed, Loading } from "../status.js";
import { Lists } from "./Lists.js";
import { useBoard } from "./useBoard.js";

export function BoardScreen({ id }: { id: number }) {
  const { board, error, reload, move, moveError, dismissMoveError, addList, addCard } = useBoard(id);

  if (error?.status === 404) {
    return (
      <main>
        <p role="alert">Board not found.</p>
        <Link to="/">Back to my boards</Link>
      </main>
    );
  }

  return (
    <main className="board">
      {board && <h1>{board.name}</h1>}
      {error && <Failed message={error.message} onRetry={() => void reload()} />}
      {moveError && (
        <div role="alert" className="error">
          <p>{moveError}</p>
          <button onClick={dismissMoveError}>Dismiss</button>
        </div>
      )}
      {!board && !error && <Loading />}
      {board && (
        <>
          {board.lists.length === 0 && <p>No lists yet. Add one, such as "To do".</p>}
          <div className="lists">
            <Lists lists={board.lists} onMove={move} onCardAdded={addCard} onUnsure={reload} />
            <div className="new-list">
              <AddForm label="New list name" button="Add list" path={`/api/boards/${id}/lists`} field="name" onSaved={addList} onUnsure={reload} />
            </div>
          </div>
        </>
      )}
    </main>
  );
}
