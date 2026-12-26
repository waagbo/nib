import { useCallback, useRef, useState, type FormEvent } from "react";
import { api, type Board } from "./api.js";
import { MY_BOARDS } from "./useBoardId.js";
import { useServerData, type OnFailure } from "./useServerData.js";

interface Props {
  id: string;
  userId: number;
  onFailure: OnFailure;
}

export function BoardScreen({ id, userId, onFailure }: Props) {
  const path = `/api/boards/${id}`;
  // While our own delete is under way, a reload that finds the Board gone is not news.
  const deleting = useRef(false);
  const onBoardFailure = useCallback<OnFailure>(
    (failure) => (deleting.current && failure.status === 404 ? undefined : onFailure(failure)),
    [onFailure],
  );
  const { data: board, error, reload, change, fail } = useServerData<Board>(path, onBoardFailure);
  // The new name while renaming, otherwise undefined.
  const [draft, setDraft] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function rename(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    if (await change(() => api("PATCH", path, { name: draft }))) setDraft(undefined);
    setBusy(false);
  }

  async function remove(name: string) {
    if (!window.confirm(`Delete the board “${name}” and everything on it? This can't be undone.`)) return;
    setBusy(true);
    const from = window.location.hash;
    deleting.current = true;
    try {
      await api("DELETE", path);
      // Unless the User has moved on meanwhile. Replaced, so Back doesn't return to the deleted Board.
      if (window.location.hash === from) window.location.replace(MY_BOARDS);
    } catch (failure) {
      deleting.current = false;
      fail(failure);
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <p>
        <a href={MY_BOARDS}>← My boards</a>
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!board ? (
        error ? (
          <button onClick={reload}>Try again</button>
        ) : (
          <p>Loading…</p>
        )
      ) : draft !== undefined ? (
        <form className="inline" onSubmit={rename}>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Board name" autoFocus />
          <button disabled={busy}>Save</button>
          <button type="button" className="quiet" onClick={() => setDraft(undefined)}>
            Cancel
          </button>
        </form>
      ) : (
        <div className="heading">
          <h1>{board.name}</h1>
          <button className="quiet" onClick={() => setDraft(board.name)}>
            Rename
          </button>
          {board.ownerId === userId && (
            <button className="danger" disabled={busy} onClick={() => remove(board.name)}>
              Delete board
            </button>
          )}
        </div>
      )}
    </main>
  );
}
