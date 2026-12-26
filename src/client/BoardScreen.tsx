import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { leaveBoardScreen } from "./address";
import { api, type Board, type Card, type List, type OpenBoard, type User } from "./api";
import { withCardAt } from "./cardOrder";
import { withListAt } from "./listOrder";
import { Lists } from "./Lists";
import { Members } from "./Members";
import { useAttempt } from "./useAttempt";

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
  const { error, setError, busy, attempt } = useAttempt();

  useEffect(() => {
    // An answer that arrives after the User has moved on is ignored.
    let current = true;
    api<OpenBoard>("GET", `/boards/${id}`).then(
      (loaded) => current && setBoard(loaded),
      (failure) => {
        if (!current) return;
        if (failure.status === 404) onMissing(failure.message);
        else setError(failure.message);
      },
    );
    return () => {
      current = false;
    };
  }, [id, onMissing, setError]);

  // How many times the Board has been asked for again.
  const reloads = useRef(0);

  // The Members and Lists come together, since Cards name their Assignees from among the Members.
  // The Board's name is left alone, so that a slow answer cannot bring back an old one.
  async function reload() {
    const asked = ++reloads.current;
    const { members, lists } = await api<OpenBoard>("GET", `/boards/${id}`);
    // A later request has a newer answer on the way.
    if (asked !== reloads.current) return;
    setBoard((current) => current && { ...current, members, lists });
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
      const renamed = await api<Board>("PATCH", `/boards/${id}`, { name: newName });
      setBoard((current) => current && { ...current, ...renamed });
      setNewName(undefined);
    });
  }

  function remove(name: string) {
    if (!window.confirm(`Delete the board “${name}”? This cannot be undone.`)) return;
    attempt(async () => {
      await api("DELETE", `/boards/${id}`);
      leaveBoardScreen(Number(id));
    });
  }

  return (
    <main>
      {error && (
        <p className="error" role="alert">
          {error}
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
          <Members board={board} user={user} onChange={reload} />
        </>
      )}
    </main>
  );
}
