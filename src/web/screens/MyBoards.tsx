import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { Board } from "../../shared/types.js";
import { AddForm } from "../AddForm.js";
import { loseGone } from "../drafts.js";
import { dismissLost, lostBoards, lostOf, subscribe } from "../lost.js";
import { Link, navigate } from "../router.js";
import { Failed, Loading, Notice } from "../status.js";
import { useResource } from "../useResource.js";
import { boardsBeingDeleted, subscribe as subscribeMoves } from "./moveQueue.js";

export function MyBoards() {
  const { data: boards, error, reload, change } = useResource<Board[]>("/api/boards");

  const open = useCallback(
    (board: Board) => {
      change((all) => [...all.filter((b) => b.id !== board.id), board]);
      navigate(`/boards/${board.id}`);
    },
    [change],
  );

  // A deletion that ends while this screen is open changes the list.
  const deleting = useSyncExternalStore(subscribeMoves, boardsBeingDeleted);
  const seen = useRef(deleting);
  useEffect(() => {
    if (seen.current === deleting) return;
    seen.current = deleting;
    void reload();
  }, [deleting, reload]);

  // Text for a board that is no longer here is not unsaved work.
  useEffect(() => {
    if (!boards) return;
    const here = new Set(boards.map((board) => board.id));
    loseGone((scope) => !here.has(scope.boardId));
  }, [boards]);
  // A string, so that an unchanged answer does not render the screen again.
  const goneMessages = useSyncExternalStore(subscribe, () =>
    JSON.stringify(
      lostBoards()
        .filter((id) => boards && !boards.some((board) => board.id === id))
        .flatMap((id) => lostOf(id).messages),
    ),
  );
  const lost = JSON.parse(goneMessages) as string[];

  return (
    <main>
      <h1>My boards</h1>
      {lost.length > 0 && <Notice messages={lost} onDismiss={() => lostBoards().forEach(dismissLost)} />}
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
