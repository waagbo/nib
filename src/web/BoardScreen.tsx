import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError, messageOf, type List, type User } from "./api.js";
import { Lists } from "./Lists.js";
import { LoadState } from "./LoadState.js";
import { Members } from "./Members.js";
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
  const errorRef = useRef<HTMLParagraphElement>(null);

  // On a phone, the button that failed can be a screenful below the message.
  useEffect(() => {
    errorRef.current?.scrollIntoView({ block: "nearest" });
  }, [saveError]);

  /** Runs a change, and says so when it could not be saved. Answers whether it was. */
  async function save(failure: string, change: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setSaveError("");
    let saved = false;
    try {
      await change();
      saved = true;
    } catch (error) {
      setSaveError(`${failure} ${messageOf(error)}`);
      // Something acted on is gone: show what is there now.
      if (error instanceof ApiError && error.status === 404) await reload();
    }
    setBusy(false);
    return saved;
  }

  const invite = (email: string) =>
    save("Nobody was invited.", async () => {
      await api.invite(boardId, email);
      await reload();
    });

  /** A change to the Lists. The server numbers them, so the Board is fetched again after it. */
  const saveList = (failure: string, change: () => Promise<unknown>) =>
    save(failure, async () => {
      await change();
      await reload();
    });

  function deleteList(list: List) {
    if (!confirm(`Delete the list “${list.name}” and its cards? This cannot be undone.`)) return;
    void saveList("The list was not deleted.", () => api.deleteList(list.id));
  }

  function removeMember(member: User) {
    if (!confirm(`Remove ${member.name} from this board?`)) return;
    void save(`${member.name} was not removed.`, async () => {
      await api.removeMember(boardId, member.id);
      await reload();
    });
  }

  function leave(name: string) {
    if (!confirm(`Leave the board “${name}”? Only its owner can invite you back.`)) return;
    void save("You have not left the board.", async () => {
      try {
        await api.removeMember(boardId, user.id);
      } catch (error) {
        // Removed already, or the board is gone: either way they are off it.
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      }
      if (onScreen.current) location.hash = "#/";
    });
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
    <main className="page board">
      <a className="back" href="#/">
        ← My boards
      </a>
      {saveError && (
        <p className="error" role="alert" ref={errorRef}>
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
          <Lists
            lists={board.lists}
            busy={busy}
            onAdd={(name) => saveList("The list was not added.", () => api.addList(boardId, name))}
            onRename={(list, name) => saveList("The new name was not saved.", () => api.changeList(list.id, { name }))}
            onMove={(list, position) => saveList("The list was not moved.", () => api.changeList(list.id, { position }))}
            onDelete={deleteList}
          />
          <Members
            board={board}
            user={user}
            busy={busy}
            onInvite={invite}
            onRemove={removeMember}
            onLeave={() => leave(board.name)}
          />
        </>
      )}
    </main>
  );
}
