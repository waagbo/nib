import { useCallback, useState, type FormEvent } from "react";
import { api, ApiError, messageOf, type User } from "./api.js";
import { LoadState } from "./LoadState.js";
import { useLoaded } from "./useLoaded.js";
import { useOnScreen } from "./useOnScreen.js";

export function BoardScreen({ boardId, user }: { boardId: string; user: User }) {
  const load = useCallback(() => api.board(boardId), [boardId]);
  const { data: board, setData: setBoard, error, reload } = useLoaded(load);
  /** The name being typed, while renaming. */
  const [newName, setNewName] = useState<string>();
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);
  const onScreen = useOnScreen();

  /** Runs a change, and says so when it could not be saved. */
  async function save(failure: string, change: () => Promise<void>) {
    setBusy(true);
    setSaveError("");
    try {
      await change();
    } catch (error) {
      setSaveError(`${failure} ${messageOf(error)}`);
      // The board is gone: show what is there now.
      if (error instanceof ApiError && error.status === 404) await reload();
    }
    setBusy(false);
  }

  function rename(event: FormEvent) {
    event.preventDefault();
    void save("The new name was not saved.", async () => {
      const renamed = await api.renameBoard(boardId, newName!);
      setBoard((current) => current && { ...current, ...renamed });
      setNewName(undefined);
    });
  }

  function remove(name: string) {
    if (!confirm(`Delete the board “${name}” and everything on it? This cannot be undone.`)) return;
    void save("The board was not deleted.", async () => {
      await api.deleteBoard(boardId);
      if (onScreen.current) location.hash = "#/";
    });
  }

  return (
    <main className="page">
      <a className="back" href="#/">
        ← My boards
      </a>
      {saveError && (
        <p className="error" role="alert">
          {saveError}
        </p>
      )}
      {!board ? (
        // A failed save that found the board gone has already said why.
        !(error && saveError.endsWith(error)) && <LoadState error={error} onRetry={() => void reload()} />
      ) : (
        <>
          {newName === undefined ? (
            <div className="heading">
              <h1>{board.name}</h1>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => {
                  setNewName(board.name);
                  setSaveError("");
                }}
              >
                Rename
              </button>
              {board.ownerId === user.id && (
                <button className="danger" disabled={busy} onClick={() => remove(board.name)}>
                  Delete
                </button>
              )}
            </div>
          ) : (
            <form
              className="heading"
              onSubmit={rename}
              noValidate
              // Like Cancel, Escape cannot call back a name that is already being saved.
              onKeyDown={(e) => e.key === "Escape" && !busy && setNewName(undefined)}
            >
              <input aria-label="Name of the board" value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
              <button type="submit" disabled={busy}>
                Save
              </button>
              <button type="button" className="secondary" disabled={busy} onClick={() => setNewName(undefined)}>
                Cancel
              </button>
            </form>
          )}
          <p>This board has no lists yet.</p>
        </>
      )}
    </main>
  );
}
