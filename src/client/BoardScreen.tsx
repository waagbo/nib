import { useCallback, useEffect, useRef, useState, type SubmitEvent } from "react";
import { boardIdIn, leaveBoardScreen } from "./address";
import { api, orReload, type Board, type Card, type List, type OpenBoard, type User } from "./api";
import { withCardAt } from "./cardOrder";
import { withListAt } from "./listOrder";
import { Lists } from "./Lists";
import { Members } from "./Members";
import { useAttempt } from "./useAttempt";

const boardGone = "This board is no longer available. It may have been deleted, or you may have been removed from it.";

interface Props {
  id: string;
  user: User;
  /** Called when there is no such Board for this User. */
  onMissing: (message: string) => void;
}

export function BoardScreen({ id, user, onMissing }: Props) {
  // undefined until loaded
  const [board, setBoard] = useState<OpenBoard>();
  // The name being typed, or undefined when not renaming
  const [newName, setNewName] = useState<string>();
  // Why the Board could not be loaded, until it is.
  const [loadError, setLoadError] = useState("");
  const { error, setError, busy, attempt } = useAttempt();

  // How many times the Board has been asked for, and the latest of those requests.
  const asks = useRef(0);
  const latest = useRef(Promise.resolve());
  const hasBeenShown = useRef(false);
  // Whether the User is deleting or leaving the Board, so that its going is their own doing.
  const leaving = useRef(false);

  /** Loads the Board, or finds that it is no longer there for this User. */
  const reload = useCallback((): Promise<void> => {
    const asked = ++asks.current;
    latest.current = api<OpenBoard>("GET", `/boards/${id}`).then(
      (loaded) => {
        // A later request has a newer answer on the way, which is the one to wait for.
        if (asked !== asks.current) return latest.current;
        hasBeenShown.current = true;
        setBoard(loaded);
        setLoadError("");
      },
      (failure) => {
        if (asked !== asks.current) return latest.current;
        if (failure.status !== 404) throw failure;
        // Unless the User has moved on in the meantime, or is on the way out by their own choice.
        if (leaving.current || boardIdIn(window.location.pathname) !== id) return;
        // A Board that was on screen has been taken away, rather than never having been there.
        onMissing(hasBeenShown.current ? boardGone : failure.message);
      },
    );
    return latest.current;
  }, [id, onMissing]);

  useEffect(() => {
    reload().catch((failure) => setLoadError(failure.message));
    // Others may have changed things while the User was away. If this fails, what is on screen
    // stays, and the next thing the User does says what is wrong.
    const comeBack = () => void reload().catch(() => {});
    window.addEventListener("focus", comeBack);
    return () => window.removeEventListener("focus", comeBack);
  }, [reload]);

  /** Waits for the Board to be deleted or left, then goes to My boards. */
  async function depart(request: Promise<unknown>) {
    leaving.current = true;
    const stayed = request.catch((failure) => {
      leaving.current = false;
      throw failure;
    });
    await orReload(stayed, reload);
    leaveBoardScreen(Number(id));
  }

  function replaceCard(card: Card) {
    setBoard(
      (current) =>
        current && {
          ...current,
          lists: current.lists.map((list) => ({
            ...list,
            cards: list.cards.map((each) => (each.id === card.id ? card : each)),
          })),
        },
    );
  }

  function placeCard(card: Card) {
    setBoard(
      (current) => current && { ...current, lists: withCardAt(current.lists, card.id, card.listId, card.position) },
    );
  }

  function placeList(list: List) {
    setBoard((current) => current && { ...current, lists: withListAt(current.lists, list.id, list.position) });
  }

  function rename(event: SubmitEvent) {
    event.preventDefault();
    attempt(async () => {
      const renamed = await orReload(api<Board>("PATCH", `/boards/${id}`, { name: newName }), reload);
      setBoard((current) => current && { ...current, ...renamed });
      setNewName(undefined);
      // So that an answer already on its way cannot bring back the old name.
      reload().catch((failure) => setError(failure.message));
    });
  }

  function remove(name: string) {
    if (!window.confirm(`Delete the board “${name}”? This cannot be undone.`)) return;
    attempt(() => depart(api("DELETE", `/boards/${id}`)));
  }

  return (
    <main>
      {(error || loadError) && (
        <p className="error" role="alert">
          {error || loadError}
        </p>
      )}
      {board && (
        <>
          {newName === undefined ? (
            <div className="board-title">
              <h1>{board.name}</h1>
              <button type="button" className="quiet" onClick={() => setNewName(board.name)}>
                Rename
              </button>
              {board.ownerId === user.id && (
                <button type="button" className="quiet danger" onClick={() => remove(board.name)} disabled={busy}>
                  Delete board
                </button>
              )}
            </div>
          ) : (
            <form className="inline-form" onSubmit={rename} noValidate>
              <label>
                Board name
                <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} />
              </label>
              <button type="submit" disabled={busy}>
                Save
              </button>
              <button
                type="button"
                className="quiet"
                disabled={busy}
                onClick={() => {
                  setNewName(undefined);
                  setError("");
                }}
              >
                Cancel
              </button>
            </form>
          )}
          <Lists board={board} onChange={reload} onCardSaved={replaceCard} onCardMoved={placeCard} onListMoved={placeList} />
          <Members board={board} user={user} onChange={reload} onLeave={(request) => depart(request)} />
        </>
      )}
    </main>
  );
}
