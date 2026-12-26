import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError, messageOf, type Card, type CardChanges, type List, type User } from "./api.js";
import { CardDialog } from "./CardDialog.js";
import { Lists } from "./Lists.js";
import { LoadState } from "./LoadState.js";
import { Members } from "./Members.js";
import { boardHref, cardHref } from "./route.js";
import { useLoaded } from "./useLoaded.js";
import { useOnScreen } from "./useOnScreen.js";

export function BoardScreen({ boardId, cardId, user }: { boardId: string; cardId?: string; user: User }) {
  const load = useCallback(() => api.board(boardId), [boardId]);
  const { data: board, setData: setBoard, error, reload } = useLoaded(load);
  /** The name being typed, while renaming. */
  const [newName, setNewName] = useState<string>();
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);
  const onScreen = useOnScreen();
  const errorRef = useRef<HTMLParagraphElement>(null);
  const open = board?.lists
    .flatMap((list) => list.cards.map((card) => ({ card, list })))
    .find(({ card }) => String(card.id) === cardId);
  /** Whether the open Card was opened from the Board, so that Back leads there. */
  const openedHere = useRef(false);
  const wasOnBoard = useRef(false);
  useEffect(() => {
    if (!cardId) wasOnBoard.current = true;
    openedHere.current = Boolean(cardId) && wasOnBoard.current;
  }, [cardId]);

  // What went wrong before a Card was opened is not about that Card.
  useEffect(() => {
    if (cardId) setSaveError("");
  }, [cardId]);

  function closeCard() {
    if (openedHere.current) {
      openedHere.current = false;
      history.back();
    } else location.replace(boardHref(Number(boardId)));
  }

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

  /** A change to the Lists or their Cards. The server numbers them, so the Board is fetched again after it. */
  const saveAndReload = (failure: string, change: () => Promise<unknown>) =>
    save(failure, async () => {
      await change();
      await reload();
    });

  /** A drag and drop move. Whatever went wrong, the Board is fetched again, to show where things are. */
  const saveDrop = (failure: string, change: () => Promise<unknown>) =>
    save(failure, async () => {
      try {
        await change();
      } catch (error) {
        // For a 404, `save` does it.
        if (!(error instanceof ApiError && error.status === 404)) await reload();
        throw error;
      }
      await reload();
    });

  function deleteList(list: List) {
    if (!confirm(`Delete the list “${list.name}” and its cards? This cannot be undone.`)) return;
    void saveAndReload("The list was not deleted.", () => api.deleteList(list.id));
  }

  function closeIfOpen(card: Card) {
    // The User may have left the Card, with Back, while the request was under way.
    if (onScreen.current && location.hash === cardHref(Number(boardId), card.id)) closeCard();
  }

  /** A change made from the open Card, which closes it once saved, or once the Card turns out to be gone. */
  function saveCard(card: Card, failure: string, change: () => Promise<unknown>) {
    void save(failure, async () => {
      try {
        await change();
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) closeIfOpen(card);
        // A refused Assignee has stopped being a Member: fetch who the Members are now.
        if (error instanceof ApiError && error.status === 400) await reload();
        throw error;
      }
      closeIfOpen(card);
      await reload();
    });
  }

  function moveCard(card: Card, listId: number, position: number) {
    return save(`The card “${card.title}” was not moved.`, async () => {
      try {
        await api.moveCard(card.id, listId, position);
      } catch (error) {
        // The 404 can be for the chosen List. The Card is closed only if it is what has gone.
        if (error instanceof ApiError && error.status === 404) {
          const now = await api.board(boardId).catch(() => undefined);
          if (now && !now.lists.some((list) => list.cards.some((each) => each.id === card.id))) closeIfOpen(card);
        }
        throw error;
      }
      await reload();
    });
  }

  function deleteCard(card: Card) {
    if (!confirm(`Delete the card “${card.title}”? This cannot be undone.`)) return;
    saveCard(card, `The card “${card.title}” was not deleted.`, () => api.deleteCard(card.id));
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
      {/* While a Card is open, it covers this, and says so itself. */}
      {saveError && !open && (
        <p className="error" role="alert" ref={errorRef}>
          {saveError}
        </p>
      )}
      {!board ? (
        // A failed save that found the board gone has already said why.
        error && saveError.endsWith(error) ? (
          <button onClick={() => void reload()}>Try again</button>
        ) : (
          <LoadState error={error} onRetry={() => void reload()} />
        )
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
          {cardId && !open && !saveError && (
            <p className="error" role="alert">
              That card does not exist. <a href={boardHref(board.id)}>Close</a>
            </p>
          )}
          <Lists
            boardId={board.id}
            lists={board.lists}
            members={board.members}
            busy={busy}
            onAdd={(name) => saveAndReload("The list was not added.", () => api.addList(boardId, name))}
            onRename={(list, name) => saveAndReload("The new name was not saved.", () => api.changeList(list.id, { name }))}
            onMove={(list, position) => saveAndReload("The list was not moved.", () => api.changeList(list.id, { position }))}
            onDelete={deleteList}
            onDropList={(list, position) => saveDrop("The list was not moved.", () => api.changeList(list.id, { position }))}
            onDropCard={(card, listId, position) =>
              saveDrop(`The card “${card.title}” was not moved.`, () => api.moveCard(card.id, listId, position))
            }
            onAddCard={(list, title) => saveAndReload("The card was not added.", () => api.addCard(list.id, title))}
          />
          {open && (
            <CardDialog
              key={open.card.id}
              card={open.card}
              lists={board.lists}
              members={board.members}
              busy={busy}
              error={saveError}
              // The message names the Card: after Back, it can show beside another one.
              onSave={(changes) =>
                saveCard(open.card, `The card “${open.card.title}” was not saved.`, () => api.changeCard(open.card.id, changes))
              }
              onMove={(listId, position) => moveCard(open.card, listId, position)}
              onDelete={() => deleteCard(open.card)}
              onClose={() => {
                setSaveError("");
                closeCard();
              }}
            />
          )}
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
