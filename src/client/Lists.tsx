import { DndContext, DragOverlay } from "@dnd-kit/core";
import { horizontalListSortingStrategy, SortableContext } from "@dnd-kit/sortable";
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { api, orReload, type Card, type List, type OpenBoard } from "./api";
import { BoardList } from "./BoardList";
import { CardDialog } from "./CardDialog";
import { cardClass, CardFace } from "./CardFace";
import { useToday } from "./dueDate";
import { ListOverlay } from "./ListOverlay";
import { useAttempt } from "./useAttempt";
import { listDragId, useBoardDrag } from "./useBoardDrag";
import { useCardMoves } from "./useCardMoves";
import { useListMoves } from "./useListMoves";

interface Props {
  board: OpenBoard;
  /** Loads the Board again after its Lists or Cards have changed. */
  onChange: () => Promise<void>;
  /** Shows a saved Card straight away. */
  onCardSaved: (card: Card) => void;
  /** Shows a moved Card in its new place straight away. */
  onCardMoved: (card: Card) => void;
  /** Shows a moved List in its new place straight away. */
  onListMoved: (list: List) => void;
}

/** The Board's Lists side by side, followed by the way to add one, and the open Card over them. */
export function Lists({ board, onChange, onCardSaved, onCardMoved, onListMoved }: Props) {
  const [openId, setOpenId] = useState<number>();
  const moves = useCardMoves(board.lists, onCardMoved, onChange);
  const today = useToday();
  // Gone when the Card, or its List, is no longer on the Board.
  const open = moves.lists.flatMap((list) => list.cards).find((card) => card.id === openId);
  const [name, setName] = useState("");
  // One change at a time, so that an older answer cannot put the Lists back in an old order.
  const { error, setError, busy, attempt } = useAttempt();
  const listMoves = useListMoves(moves.lists, onListMoved, onChange);
  const drag = useBoardDrag(
    listMoves.lists,
    (cardId, listId, position) => {
      // An earlier complaint must not stand in the way of hearing how this goes.
      setError("");
      void moves.move(cardId, listId, position);
    },
    moveList,
  );

  // A failed move is told on the open Card, if there is one, and otherwise here.
  const shownError = error || (open ? "" : moves.error);
  const alert = useRef<HTMLParagraphElement>(null);
  // It may be scrolled out of view on a small screen.
  useEffect(() => {
    // Braces, since some browsers answer a promise, which React would take for a cleanup.
    alert.current?.scrollIntoView({ block: "nearest" });
  }, [shownError]);

  // The Card whose going needs no telling.
  const accountedFor = useRef<number>(undefined);

  /**
   * Says that what the User acted on is gone, and loads the Board without it. This is told
   * here, since the part of the screen that found out goes with it.
   */
  function reportGone(message: string) {
    setError(message);
    onChange().catch(() => {});
  }

  // The open Card can be taken away by loading the Board again, which closes it.
  useEffect(() => {
    if (openId === undefined || open) return;
    setOpenId(undefined);
    // Unless it is the User's own doing, or what they did to it has already said that it is gone.
    if (openId === accountedFor.current || openId === moves.unfound) return;
    // An earlier complaint about a move must not stand in the way of this.
    moves.clearError();
    setError("The card you had open was deleted");
  }, [openId, open, moves, setError]);

  function openCard(card: Card) {
    accountedFor.current = undefined;
    setError("");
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
      await orReload(api("POST", `/boards/${board.id}/lists`, { name }), onChange);
      // Unless the next name has been typed in the meantime.
      setName((typed) => (typed === name ? "" : typed));
      await onChange();
    });
  }

  function moveList(listId: number, position: number) {
    moves.clearError();
    attempt(() => listMoves.move(listId, position));
  }

  /** Changes one List, then shows what the server now has. */
  function change(method: "PATCH" | "DELETE", list: List, body?: object, done?: () => void) {
    moves.clearError();
    attempt(async () => {
      await orReload(api(method, `/lists/${list.id}`, body), onChange);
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
          <SortableContext
            items={drag.lists.map((list) => listDragId(list.id))}
            strategy={horizontalListSortingStrategy}
          >
            {drag.lists.length > 0 && (
              <ul aria-label="Lists">
                {drag.lists.map((list, index) => (
                  <BoardList
                    key={list.id}
                    list={list}
                    members={board.members}
                    first={index === 0}
                    last={index === drag.lists.length - 1}
                    busy={busy}
                    moving={moves.moving}
                    onRename={(newName, done) => change("PATCH", list, { name: newName }, done)}
                    onMove={(by) => moveList(list.id, index + by)}
                    onDelete={() => change("DELETE", list)}
                    onCancel={() => setError("")}
                    onOpenCard={openCard}
                    onCardsChange={onChange}
                    onGone={reportGone}
                  />
                ))}
              </ul>
            )}
          </SortableContext>
          <DragOverlay>
            {drag.draggedCard && (
              <div className={`${cardClass(drag.draggedCard, today)} overlay`}>
                <CardFace card={drag.draggedCard} members={board.members} today={today} />
              </div>
            )}
            {drag.draggedList && <ListOverlay list={drag.draggedList} members={board.members} today={today} />}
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
          onDeleting={(underWay) => (accountedFor.current = underWay ? open.id : undefined)}
          onDeleted={() => {
            // Closed first, so that it is not taken for someone else's doing.
            setOpenId(undefined);
            onChange().catch((failure) => setError(failure.message));
          }}
          onGone={(message) => {
            accountedFor.current = open.id;
            reportGone(message);
          }}
          onClose={closeCard}
        />
      )}
    </section>
  );
}
