import { useState, type FormEvent } from "react";
import { api, type ApiError, type Board } from "./api.js";
import { MY_BOARDS } from "./useBoardId.js";
import { useServerData } from "./useServerData.js";

interface Props {
  id: string;
  userId: number;
  onFailure: (failure: ApiError) => string | undefined;
}

export function BoardScreen({ id, userId, onFailure }: Props) {
  const path = `/api/boards/${id}`;
  const { data: board, error, reload, change, fail } = useServerData<Board>(path, onFailure);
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
    try {
      await api("DELETE", path);
      window.location.hash = MY_BOARDS;
    } catch (failure) {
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
