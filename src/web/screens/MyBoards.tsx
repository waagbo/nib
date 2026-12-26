import { useCallback } from "react";
import type { Board } from "../../shared/types.js";
import { AddForm } from "../AddForm.js";
import { Link, navigate } from "../router.js";
import { Failed, Loading } from "../status.js";
import { useResource } from "../useResource.js";

export function MyBoards() {
  const { data: boards, error, reload, change } = useResource<Board[]>("/api/boards");

  const open = useCallback(
    (board: Board) => {
      change((all) => [...all.filter((b) => b.id !== board.id), board]);
      navigate(`/boards/${board.id}`);
    },
    [change],
  );

  return (
    <main>
      <h1>My boards</h1>
      {error && <Failed message={error.message} onRetry={() => void reload()} />}
      {!boards && !error && <Loading />}
      {boards?.length === 0 && <p>No boards yet. Create your first one below.</p>}
      <ul className="boards">
        {boards?.map((board) => (
          <li key={board.id}>
            <Link to={`/boards/${board.id}`}>{board.name}</Link>
          </li>
        ))}
      </ul>
      <AddForm label="New board name" button="Create board" path="/api/boards" field="name" onSaved={open} onUnsure={reload} />
    </main>
  );
}
