import { DndContext, DragOverlay } from "@dnd-kit/core";
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { api, type Card, type List, type OpenBoard } from "./api";
import { BoardList } from "./BoardList";
import { CardDialog } from "./CardDialog";
import { cardClass, CardFace } from "./CardFace";
import { useToday } from "./dueDate";
import { useAttempt } from "./useAttempt";
import { useCardDrag } from "./useCardDrag";
import { useCardMoves } from "./useCardMoves";

interface Props {
  board: OpenBoard;
  /** Loads the Board again after its Lists or Cards have changed. */
  onChange: () => Promise<void>;
  /** Shows a saved Card straight away. */
  onCardSaved: (card: Card) => void;
  /** Shows a moved Card in its new place straight away. */
  onCardMoved: (card: Card) => void;
}

/** The Board's Lists side by side, followed by the way to add one, and the open Card over them. */
export function Lists({ board, onChange, onCardSaved, onCardMoved }: Props) {
  const [openId, setOpenId] = useState<number>();
  const moves = useCardMoves(board.lists, onCardMoved, onChange);
  const drag = useCardDrag(moves.lists, (cardId, listId, position) => {
    // An earlier complaint must not stand in the way of hearing how this goes.
    setError("");
    void moves.move(cardId, listId, position);
  });
  const today = useToday();
  // Gone when the Card, or its List, is no longer on the Board.
  const open = moves.lists.flatMap((list) => list.cards).find((card) => card.id === openId);
  const [name, setName] = useState("");
  // One change at a time, so that an older answer cannot put the Lists back in an old order.
  const { error, setError, busy, attempt } = useAttempt();

  // A failed move is told on the open Card, if there is one, and otherwise here.
  const shownError = error || (open ? "" : moves.error);
  const alert = useRef<HTMLParagraphElement>(null);
  // It may be scrolled out of view on a small screen.
  useEffect(() => {
    // Braces, since some browsers answer a promise, which React would take for a cleanup.
    alert.current?.scrollIntoView({ block: "nearest" });
  }, [shownError]);

  function openCard(card: Card) {
    moves.clearError();
    setOpenId(card.id);
  }

  function closeCard() {
    moves.clearError();
    setOpenId(undefined);
    // A moved Card is a new element, which the dialog cannot hand the focus back to by itself.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) {
        document.querySelector<HTMLElement>(`[data-card="${openId}"]`)?.focus();
      }
    });
  }

  function add(event: SubmitEvent) {
    event.preventDefault();
    moves.clearError();
    attempt(async () => {
      await api("POST", `/boards/${board.id}/lists`, { name });
      // Unless the next name has been typed in the meantime.
      setName((typed) => (typed === name ? "" : typed));
      await onChange();
    });
  }

  /** Changes one List, then shows what the server now has. */
  function change(method: "PATCH" | "DELETE", list: List, body?: object, done?: () => void) {
    moves.clearError();
    attempt(async () => {
      await api(method, `/lists/${list.id}`, body);
      done?.();
      await onChange();
    });
  }

  return (
    <section className="lists">
      {shownError && (
        <p className="error" role="alert" ref={alert}>
          {shownError}
        </p>
      )}
      <div className="list-row">
        <DndContext {...drag.context}>
          {drag.lists.length > 0 && (
            <ul aria-label="Lists">
              {drag.lists.map((list, index) => (
                <BoardList
                  key={list.id}
                  list={list}
                  members={board.members}
                  first={index === 0}
                  last={index === board.lists.length - 1}
                  busy={busy}
                  moving={moves.moving}
                  onRename={(newName, done) => change("PATCH", list, { name: newName }, done)}
                  onMove={(by) => change("PATCH", list, { position: index + by })}
                  onDelete={() => change("DELETE", list)}
                  onCancel={() => setError("")}
                  onOpenCard={openCard}
                  onCardsChange={onChange}
                />
              ))}
            </ul>
          )}
          <DragOverlay>
            {drag.dragged && (
              <div className={`${cardClass(drag.dragged, today)} overlay`}>
                <CardFace card={drag.dragged} members={board.members} today={today} />
              </div>
            )}
          </DragOverlay>
        </DndContext>
        <form className="add-list" onSubmit={add} noValidate>
          {board.lists.length === 0 && <p>This board has no lists yet. Add one, such as “To do”, to get started.</p>}
          <label>
            Add a list
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button type="submit" disabled={busy}>
            Add list
          </button>
        </form>
      </div>
      {open && (
        <CardDialog
          key={open.id}
          card={open}
          members={board.members}
          lists={moves.lists}
          moving={moves.moving}
          moveError={moves.error}
          onMove={(listId, position) => moves.move(open.id, listId, position)}
          onAssigneeRefused={() => onChange().catch((failure) => setError(failure.message))}
          onSaved={(card) => {
            onCardSaved(card);
            // The change is saved whether or not the Board can be loaded again.
            onChange().catch((failure) => setError(failure.message));
          }}
          onDeleted={() => onChange().catch((failure) => setError(failure.message))}
          onClose={closeCard}
        />
      )}
    </section>
  );
}
