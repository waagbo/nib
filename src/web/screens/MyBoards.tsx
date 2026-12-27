import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { Board } from "../../shared/types.js";
import { AddForm } from "../AddForm.js";
import {
  dismissFailedSave,
  failedSaves,
  loseCardsOfDeletedBoards,
  subscribe as subscribeCards,
} from "../cardDrafts.js";
import { loseGone } from "../drafts.js";
import { subscribe as subscribeLost, timesGone, useLostElsewhere } from "../lost.js";
import { Link, navigate } from "../router.js";
import { Failed, Loading, Notice } from "../status.js";
import { useResource } from "../useResource.js";
import { boardsBeingDeleted, dismissError, errorsForMyBoards, subscribe as subscribeChanges } from "./changeQueue.js";

export function MyBoards() {
  const { data: boards, error, reload, change } = useResource<Board[]>("/api/boards");

  const open = useCallback(
    (board: Board) => {
      change((all) => [...all.filter((b) => b.id !== board.id), board]);
      navigate(`/boards/${board.id}`);
    },
    [change],
  );

  // A deletion that ends, or something found to be gone, changes the list.
  const deleting = useSyncExternalStore(subscribeChanges, boardsBeingDeleted);
  const gone = useSyncExternalStore(subscribeLost, timesGone);
  const news = `${deleting}/${gone}`;
  const seen = useRef(news);
  useEffect(() => {
    if (seen.current === news) return;
    seen.current = news;
    void reload();
  }, [news, reload]);

  // Text for a board that is no longer here is not unsaved work.
  const here = useMemo(() => boards && new Set(boards.map((board) => board.id)), [boards]);
  useEffect(() => {
    if (!here) return;
    loseGone((scope) => !here.has(scope.boardId));
    loseCardsOfDeletedBoards((boardId) => !here.has(boardId));
  }, [here]);
  const lost = useLostElsewhere(here);
  const errors = JSON.parse(
    useSyncExternalStore(subscribeChanges, () => JSON.stringify(errorsForMyBoards(here))),
  ) as ReturnType<typeof errorsForMyBoards>;
  const saves = JSON.parse(useSyncExternalStore(subscribeCards, () => JSON.stringify(failedSaves()))) as ReturnType<
    typeof failedSaves
  >;
  const messages = [...errors.map(({ error }) => error), ...saves.map(({ message }) => message), ...lost.messages];

  function dismiss() {
    errors.forEach(({ boardId }) => dismissError(boardId));
    saves.forEach(({ boardId }) => dismissFailedSave(boardId));
    lost.dismiss();
  }

  return (
    <main>
      <h1>My boards</h1>
      {messages.length > 0 && <Notice messages={messages} onDismiss={dismiss} />}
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
