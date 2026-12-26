import { useCallback, useRef, useState, type FormEvent } from "react";
import { api, type BoardDetails } from "./api.js";
import { Lists } from "./Lists.js";
import { Members } from "./Members.js";
import { MY_BOARDS } from "./useBoardId.js";
import { useServerData, type OnFailure } from "./useServerData.js";

interface Props {
  id: string;
  userId: number;
  onFailure: OnFailure;
}

export function BoardScreen({ id, userId, onFailure }: Props) {
  const path = `/api/boards/${id}`;
  // While we are deleting or leaving, a reload that finds the Board gone is not news.
  const departing = useRef(false);
  const onBoardFailure = useCallback<OnFailure>(
    (failure) => (departing.current && failure.status === 404 ? undefined : onFailure(failure)),
    [onFailure],
  );
  const { data: board, error, reload, change, fail } = useServerData<BoardDetails>(path, onBoardFailure);
  // The new name while renaming, otherwise undefined.
  const [draft, setDraft] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function rename(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    if (await change(() => api("PATCH", path, { name: draft }))) setDraft(undefined);
    setBusy(false);
  }

  /** Makes a request that takes the Board away from us, then goes to My boards. */
  async function depart(confirmation: string, url: string) {
    if (!window.confirm(confirmation)) return;
    setBusy(true);
    const from = window.location.hash;
    departing.current = true;
    try {
      await api("DELETE", url);
      // Unless the User has moved on meanwhile. Replaced, so Back doesn't return to a Board that is gone.
      if (window.location.hash === from) window.location.replace(MY_BOARDS);
    } catch (failure) {
      departing.current = false;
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
            <button
              className="danger"
              disabled={busy}
              onClick={() => depart(`Delete the board “${board.name}” and everything on it? This can't be undone.`, path)}
            >
              Delete board
            </button>
          )}
        </div>
      )}
      {board && <Lists board={board} reload={reload} fail={fail} disabled={busy} />}
      {board && (
        <Members
          board={board}
          userId={userId}
          reload={reload}
          fail={fail}
          disabled={busy}
          onLeave={() =>
            depart(
              `Leave the board “${board.name}”? You'll need to be invited again to get back.`,
              `${path}/members/${userId}`,
            )
          }
        />
      )}
    </main>
  );
}
