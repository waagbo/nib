import {
  closestCenter,
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState } from "react";
import { LIMITS, type Card, type FullBoard, type ListWithCards, type User } from "../shared/types";
import { api } from "./api";
import { findList, formatDate, isOverdue, moveCard } from "./cards";
import { navigate } from "./router";
import type { Change } from "./useBoard";
import { Avatar, Composer, EditableName } from "./ui";

type Id = { type: "card" | "list"; id: number };

const parse = (key: string | number): Id => {
  const [type, id] = String(key).split("-") as [Id["type"], string];
  return { type, id: Number(id) };
};

export function Lists({ board, change }: { board: FullBoard; change: Change }) {
  // While a drag is going on, `draft` is the board as it would be if dropped now.
  const [drag, setDrag] = useState<{ active: Id; draft: FullBoard }>();
  const shown = drag?.draft ?? board;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // On a touch screen a swipe scrolls; a press and hold picks up.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    // Space picks up and drops. Enter is left to open the card.
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );

  const collisions: CollisionDetection = (args) => {
    const all = args.droppableContainers;
    const isList = (key: string | number) => parse(key).type === "list";
    if (parse(args.active.id).type === "list") {
      return closestCenter({ ...args, droppableContainers: all.filter((c) => isList(c.id)) });
    }
    if (!args.pointerCoordinates) return closestCorners(args); // keyboard
    const under = pointerWithin(args);
    const card = under.find((hit) => !isList(hit.id));
    if (card) return [card];
    const list = under[0] && shown.lists.find((l) => l.id === parse(under[0]!.id).id);
    if (!list) return closestCorners(args);
    if (!list.cards.length) return under;
    // In the gap between cards: the nearest card of the list under the pointer.
    const inList = new Set(list.cards.map((c) => `card-${c.id}`));
    return closestCenter({ ...args, droppableContainers: all.filter((c) => inList.has(String(c.id))) });
  };

  /** Moves the dragged card into another list as soon as it is dragged over it. */
  function onDragOver({ active, over }: DragOverEvent) {
    if (!drag || !over || drag.active.type !== "card") return;
    const cardId = drag.active.id;
    const target = parse(over.id);
    const from = findList(drag.draft, cardId);
    const to = target.type === "list" ? drag.draft.lists.find((l) => l.id === target.id) : findList(drag.draft, target.id);
    if (!from || !to || from === to) return;
    let position = to.cards.length;
    if (target.type === "card") {
      const index = to.cards.findIndex((c) => c.id === target.id);
      const rect = active.rect.current.translated;
      const below = rect && rect.top > over.rect.top + over.rect.height / 2;
      position = index + (below ? 1 : 0);
    }
    setDrag({ ...drag, draft: moveCard(drag.draft, cardId, to.id, position) });
  }

  function onDragEnd({ over }: DragEndEvent) {
    setDrag(undefined);
    if (!drag || !over) return;
    const { id } = drag.active;
    const target = parse(over.id);

    if (drag.active.type === "list") {
      const from = board.lists.findIndex((l) => l.id === id);
      const position = board.lists.findIndex((l) => l.id === target.id);
      if (position < 0 || from === position) return;
      change(
        () => api("PATCH", `/lists/${id}`, { position }),
        (b) => ({
          ...b,
          lists: arrayMove(b.lists, b.lists.findIndex((l) => l.id === id), position),
        }),
      );
      return;
    }

    const list = findList(drag.draft, id);
    if (!list) return;
    let position = list.cards.findIndex((c) => c.id === id);
    if (target.type === "card") {
      const overIndex = list.cards.findIndex((c) => c.id === target.id);
      if (overIndex >= 0) position = overIndex;
    }
    const original = findList(board, id);
    if (original?.id === list.id && original.cards.findIndex((c) => c.id === id) === position) return;
    change(
      () => api("POST", `/cards/${id}/move`, { listId: list.id, position }),
      (b) => moveCard(b, id, list.id, position),
    );
  }

  const activeCard =
    drag?.active.type === "card" ? findList(shown, drag.active.id)?.cards.find((c) => c.id === drag.active.id) : undefined;
  const activeList = drag?.active.type === "list" ? shown.lists.find((l) => l.id === drag.active.id) : undefined;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisions}
      onDragStart={({ active }) => setDrag({ active: parse(active.id), draft: board })}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDrag(undefined)}
    >
      <div className={drag ? "lists dragging" : "lists"}>
        <SortableContext items={shown.lists.map((l) => `list-${l.id}`)} strategy={horizontalListSortingStrategy}>
          {shown.lists.map((list) => (
            <ListColumn key={list.id} list={list} board={shown} change={change} />
          ))}
        </SortableContext>
        <div className="new-list">
          <Composer
            open="Add list"
            placeholder="List name"
            submit="Add list"
            maxLength={LIMITS.name}
            onAdd={(name) => change(() => api("POST", `/boards/${board.id}/lists`, { name }))}
          />
        </div>
      </div>
      <DragOverlay>
        {activeCard && (
          <div className="card overlay">
            <CardFace card={activeCard} members={shown.members} />
          </div>
        )}
        {activeList && (
          <div className="list overlay">
            <header>
              <strong>{activeList.name}</strong>
              <small>{activeList.cards.length} cards</small>
            </header>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function ListColumn({ list, board, change }: { list: ListWithCards; board: FullBoard; change: Change }) {
  const sortable = useSortable({ id: `list-${list.id}` });
  const index = board.lists.findIndex((l) => l.id === list.id);

  function moveTo(position: number) {
    change(
      () => api("PATCH", `/lists/${list.id}`, { position }),
      (b) => ({ ...b, lists: arrayMove(b.lists, index, position) }),
    );
  }

  function remove() {
    const cards = list.cards.length === 1 ? "its 1 card" : `its ${list.cards.length} cards`;
    if (list.cards.length && !confirm(`Delete the list "${list.name}" and ${cards}?`)) return;
    change(
      () => api("DELETE", `/lists/${list.id}`),
      (b) => ({ ...b, lists: b.lists.filter((l) => l.id !== list.id) }),
    );
  }

  return (
    <section
      className={sortable.isDragging ? "list placeholder" : "list"}
      aria-label={list.name}
      ref={sortable.setNodeRef}
      style={{ transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition }}
    >
      <header>
        <button
          type="button"
          className="handle"
          aria-label={`Drag list ${list.name}`}
          ref={sortable.setActivatorNodeRef}
          {...sortable.attributes}
          {...sortable.listeners}
        >
          ⠿
        </button>
        <h2>
          <EditableName
            label="list"
            value={list.name}
            onSave={(name) =>
              change(
                () => api("PATCH", `/lists/${list.id}`, { name }),
                (b) => ({ ...b, lists: b.lists.map((l) => (l.id === list.id ? { ...l, name } : l)) }),
              )
            }
          />
        </h2>
        <details
          className="menu"
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && (e.currentTarget.open = false)}
        >
          <summary aria-label={`Actions for list ${list.name}`}>⋯</summary>
          {/* Keeps focus in the menu in browsers that do not focus a clicked button. */}
          <div onMouseDown={(e) => e.preventDefault()}>
            <button type="button" disabled={index === 0} onClick={() => moveTo(index - 1)}>
              Move left
            </button>
            <button type="button" disabled={index === board.lists.length - 1} onClick={() => moveTo(index + 1)}>
              Move right
            </button>
            <button type="button" className="danger" onClick={remove}>
              Delete list
            </button>
          </div>
        </details>
      </header>
      <SortableContext items={list.cards.map((c) => `card-${c.id}`)} strategy={verticalListSortingStrategy}>
        <ul className="cards">
          {list.cards.map((card) => (
            <CardItem key={card.id} card={card} boardId={board.id} members={board.members} />
          ))}
        </ul>
      </SortableContext>
      <Composer
        open="Add card"
        placeholder="Card title"
        submit="Add card"
        maxLength={LIMITS.title}
        onAdd={(title) => change(() => api("POST", `/lists/${list.id}/cards`, { title }))}
      />
    </section>
  );
}

function CardItem({ card, boardId, members }: { card: Card; boardId: number; members: User[] }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `card-${card.id}`,
  });
  const open = () => navigate(`/boards/${boardId}/cards/${card.id}`, { state: "from-board" });
  return (
    <li
      className={isDragging ? "card placeholder" : "card"}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !isDragging) {
          event.preventDefault();
          open();
        } else listeners?.onKeyDown?.(event);
      }}
    >
      <CardFace card={card} members={members} />
    </li>
  );
}

function CardFace({ card, members }: { card: Card; members: User[] }) {
  const assignee = members.find((member) => member.id === card.assigneeId);
  const overdue = card.dueDate !== null && isOverdue(card.dueDate);
  return (
    <>
      <span className="card-title">{card.title}</span>
      {(card.dueDate || assignee) && (
        <span className="card-meta">
          {card.dueDate && (
            <span className={overdue ? "due overdue" : "due"}>
              {overdue ? "Overdue · " : "Due "}
              {formatDate(card.dueDate)}
            </span>
          )}
          <span className="spacer" />
          {assignee && <Avatar id={assignee.id} name={assignee.name} />}
        </span>
      )}
    </>
  );
}
