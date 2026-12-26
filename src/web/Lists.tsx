import { DndContext, DragOverlay, MeasuringStrategy } from "@dnd-kit/core";
import { horizontalListSortingStrategy, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Card, ListWithCards, User } from "./api.js";
import { formatDate, useToday } from "./dates.js";
import { cardDragId, listDragId, useBoardDrag, type DragData } from "./drag.js";
import { memberName } from "./memberName.js";
import { cardHref } from "./route.js";

interface Props {
  boardId: number;
  lists: ListWithCards[];
  members: User[];
  busy: boolean;
  /** Each of these answers whether the change was saved. */
  onAdd: (name: string) => Promise<boolean>;
  onRename: (list: ListWithCards, name: string) => Promise<boolean>;
  onMove: (list: ListWithCards, position: number) => Promise<boolean>;
  onDelete: (list: ListWithCards) => void;
  onAddCard: (list: ListWithCards, title: string) => Promise<boolean>;
  /** A drop. Unlike the others, these fetch the Board again even when the change failed. */
  onDropList: (list: ListWithCards, position: number) => Promise<boolean>;
  onDropCard: (card: Card, listId: number, position: number) => Promise<boolean>;
}

/** The Lists of a Board side by side, and a way to add one. */
export function Lists({ boardId, lists, members, busy, onAdd, onRename, onMove, onDelete, onAddCard, onDropList, onDropCard }: Props) {
  const [name, setName] = useState("");
  const today = useToday();
  const { shown, active, dndProps } = useBoardDrag(lists, { onMoveList: onDropList, onMoveCard: onDropCard });
  const draggedList = active?.type === "list" ? shown.find((list) => list.id === active.listId) : undefined;
  const draggedCard =
    active?.type === "card" ? shown.flatMap((list) => list.cards).find((card) => card.id === active.cardId) : undefined;

  async function add(event: FormEvent) {
    event.preventDefault();
    // A refused name stays, to be corrected.
    if (await onAdd(name)) setName("");
  }

  return (
    <div className="lists">
      {/* Measured throughout, since a Card changing List changes the heights of both. */}
      <DndContext {...dndProps} measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}>
        <SortableContext items={shown.map((list) => listDragId(list.id))} strategy={horizontalListSortingStrategy}>
          {shown.map((list, index) => (
            <ListView
              key={list.id}
              boardId={boardId}
              list={list}
              members={members}
              today={today}
              first={index === 0}
              last={index === shown.length - 1}
              busy={busy}
              onRename={(newName) => onRename(list, newName)}
              onMove={(by) => void onMove(list, index + by)}
              onDelete={() => onDelete(list)}
              onAddCard={(title) => onAddCard(list, title)}
            />
          ))}
        </SortableContext>
        {/* What follows the pointer. It is not cut off where the Lists scroll. */}
        <DragOverlay>
          {draggedCard && (
            <div className={`${cardClass(draggedCard, today)} lifted`}>
              <CardFace card={draggedCard} members={members} today={today} />
            </div>
          )}
          {draggedList && (
            <div className="list lifted">
              <div className="list-header">
                <h2>{draggedList.name}</h2>
              </div>
              <ul className="cards">
                {draggedList.cards.map((card) => (
                  <li key={card.id} className={cardClass(card, today)}>
                    <CardFace card={card} members={members} today={today} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </DragOverlay>
      </DndContext>
      <form className="list add-list" onSubmit={add} noValidate>
        <label>
          New list
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name of the list" />
        </label>
        <button type="submit" disabled={busy}>
          Add list
        </button>
      </form>
    </div>
  );
}

interface ListViewProps {
  boardId: number;
  list: ListWithCards;
  members: User[];
  today: string;
  first: boolean;
  last: boolean;
  busy: boolean;
  onRename: (name: string) => Promise<boolean>;
  /** -1 is one to the left, 1 one to the right. */
  onMove: (by: -1 | 1) => void;
  onDelete: () => void;
  onAddCard: (title: string) => Promise<boolean>;
}

function ListView({ boardId, list, members, today, first, last, busy, onRename, onMove, onDelete, onAddCard }: ListViewProps) {
  /** The title of the Card being added. */
  const [title, setTitle] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  /** While renaming: the name as it was when renaming began, and as typed so far. */
  const [renaming, setRenaming] = useState<{ from: string; to: string }>();
  const ref = useRef<HTMLElement | null>(null);
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id: listDragId(list.id),
    data: { type: "list", listId: list.id } satisfies DragData,
    disabled: { draggable: busy },
  });

  useEffect(() => {
    if (isDragging) setMenuOpen(false);
  }, [isDragging]);

  // A tap or click elsewhere closes the menu.
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  async function rename(event: FormEvent) {
    event.preventDefault();
    // An untouched name is not sent: it could overwrite a colleague's newer one.
    if (renaming!.to === renaming!.from || (await onRename(renaming!.to))) setRenaming(undefined);
  }

  async function addCard(event: FormEvent) {
    event.preventDefault();
    // A refused title stays, to be corrected.
    if (await onAddCard(title)) setTitle("");
  }

  /** A choice in the menu closes it. */
  const choose = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };

  return (
    <section
      ref={(element) => {
        ref.current = element;
        setNodeRef(element);
      }}
      className={isDragging ? "list dragging" : "list"}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      aria-label={list.name}
      // Like Cancel, Escape cannot call back a name that is already being saved.
      onKeyDown={(e) => {
        if (e.key !== "Escape" || busy) return;
        setMenuOpen(false);
        setRenaming(undefined);
      }}
    >
      {!renaming ? (
        <div className="list-header">
          <h2 className="handle" {...listeners}>
            {list.name}
          </h2>
          <button
            className="secondary"
            aria-label={`Menu of ${list.name}`}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            ⋯
          </button>
        </div>
      ) : (
        <form className="list-rename" onSubmit={rename} noValidate>
          <input aria-label="Name of the list" value={renaming.to} onChange={(e) => setRenaming({ ...renaming, to: e.target.value })} autoFocus />
          <button type="submit" disabled={busy}>
            Save
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => setRenaming(undefined)}>
            Cancel
          </button>
        </form>
      )}
      {menuOpen && !renaming && (
        <div className="list-menu">
          <button className="secondary" disabled={busy} onClick={choose(() => setRenaming({ from: list.name, to: list.name }))}>
            Rename
          </button>
          <button className="secondary" disabled={busy || first} onClick={choose(() => onMove(-1))}>
            Move left
          </button>
          <button className="secondary" disabled={busy || last} onClick={choose(() => onMove(1))}>
            Move right
          </button>
          <button className="danger" disabled={busy} onClick={choose(onDelete)}>
            Delete
          </button>
        </div>
      )}
      <SortableContext items={list.cards.map((card) => cardDragId(card.id))} strategy={verticalListSortingStrategy}>
        <ul className="cards">
          {list.cards.map((card) => (
            <CardItem key={card.id} boardId={boardId} card={card} listId={list.id} members={members} today={today} busy={busy} />
          ))}
        </ul>
      </SortableContext>
      <form className="add-card" onSubmit={addCard} noValidate>
        <input
          aria-label={`Title of a new card in ${list.name}`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="New card"
        />
        <button type="submit" className="secondary" disabled={busy}>
          Add
        </button>
      </form>
    </section>
  );
}

const isOverdue = (card: Card, today: string) => card.dueDate !== null && card.dueDate < today;
const cardClass = (card: Card, today: string) => (isOverdue(card, today) ? "card overdue" : "card");

interface CardItemProps {
  boardId: number;
  card: Card;
  /** The List it is shown in, which during a drag may not yet be the one it is saved in. */
  listId: number;
  members: User[];
  today: string;
  busy: boolean;
}

/** A Card in its List. A click opens it, and a drag moves it. */
function CardItem({ boardId, card, listId, members, today, busy }: CardItemProps) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id: cardDragId(card.id),
    data: { type: "card", listId, cardId: card.id } satisfies DragData,
    disabled: { draggable: busy },
  });
  return (
    <li
      ref={setNodeRef}
      className={isDragging ? "dragging" : undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...listeners}
    >
      {/* Not draggable as a link, which would take the mouse away from the drag. */}
      <a className={cardClass(card, today)} href={cardHref(boardId, card.id)} draggable={false}>
        <CardFace card={card} members={members} today={today} />
      </a>
    </li>
  );
}

/** What a Card shows on the Board. */
function CardFace({ card, members, today }: { card: Card; members: User[]; today: string }) {
  const assignee = members.find((member) => member.id === card.assigneeId);
  return (
    <>
      <span>{card.title}</span>
      {card.dueDate && (
        <small>
          {isOverdue(card, today) ? "Overdue: " : "Due "}
          {formatDate(card.dueDate)}
        </small>
      )}
      {assignee && <small className="assignee">{memberName(assignee, members)}</small>}
    </>
  );
}
