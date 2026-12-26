import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState } from "react";
import { isOverdue } from "../shared/dates.js";
import { limits, type BoardDetail, type Card, type ListWithCards, type User } from "../shared/types.js";
import { api } from "./api.js";
import { AddForm, EditableName } from "./forms.js";
import { initials } from "./Members.js";
import type { Change } from "./types.js";

const cardKey = (id: number) => `card-${id}`;
const listKey = (id: number) => `list-${id}`;

/** The list that a dragged-over card or list belongs to. */
function listAt(lists: ListWithCards[], key: string) {
  return lists.find((l) => listKey(l.id) === key || l.cards.some((c) => cardKey(c.id) === key));
}

function shortDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(2000, month! - 1, day);
  value.setFullYear(year!);
  return value.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: year === new Date().getFullYear() ? undefined : "numeric",
  });
}

function CardFace({ card, members }: { card: Card; members: User[] }) {
  const assignee = members.find((m) => m.id === card.assigneeId);
  const late = card.dueDate !== null && isOverdue(card.dueDate);
  return (
    <>
      <span className="title">{card.title}</span>
      {(card.dueDate || assignee) && (
        <span className="meta">
          {card.dueDate && (
            <span className={late ? "due overdue" : "due"}>
              {late ? "Overdue · " : "Due "}
              {shortDate(card.dueDate)}
            </span>
          )}
          {assignee && (
            <span className="avatar" title={assignee.name} aria-label={`Assigned to ${assignee.name}`}>
              {initials(assignee.name)}
            </span>
          )}
        </span>
      )}
    </>
  );
}

function SortableCard({ card, members, onOpen }: { card: Card; members: User[]; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: cardKey(card.id),
  });
  return (
    <li
      ref={setNodeRef}
      className={isDragging ? "card dragging" : "card"}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      onKeyDown={(e) => {
        // Enter opens the card; Space picks it up and puts it down.
        if (e.key === "Enter" && !isDragging) {
          e.preventDefault();
          onOpen();
        } else listeners?.onKeyDown?.(e);
      }}
    >
      <CardFace card={card} members={members} />
    </li>
  );
}

function Column(props: {
  list: ListWithCards;
  count: number;
  members: User[];
  change: Change;
  onOpen: (cardId: number) => void;
}) {
  const { list, change } = props;
  const { setNodeRef } = useDroppable({ id: listKey(list.id) });

  const moveList = (position: number) =>
    void change(
      () => api("PATCH", `/lists/${list.id}`, { position }),
      (b) => {
        const from = b.lists.findIndex((l) => l.id === list.id);
        return { ...b, lists: arrayMove(b.lists, from, position) };
      },
    );

  return (
    <section className="list" aria-label={list.name}>
      <div className="listhead">
        <h2>
          <EditableName
            label="Rename list"
            value={list.name}
            maxLength={limits.name}
            onSave={(name) => void change(() => api("PATCH", `/lists/${list.id}`, { name }))}
          />
        </h2>
        <button
          className="icon"
          aria-label={`Move ${list.name} left`}
          disabled={list.position === 0}
          onClick={() => moveList(list.position - 1)}
        >
          ‹
        </button>
        <button
          className="icon"
          aria-label={`Move ${list.name} right`}
          disabled={list.position >= props.count - 1}
          onClick={() => moveList(list.position + 1)}
        >
          ›
        </button>
        <button
          className="icon"
          aria-label={`Delete ${list.name}`}
          onClick={() => {
            if (!confirm(`Delete the list "${list.name}" and its ${list.cards.length} card(s)?`)) return;
            void change(() => api("DELETE", `/lists/${list.id}`));
          }}
        >
          ×
        </button>
      </div>
      <SortableContext items={list.cards.map((c) => cardKey(c.id))} strategy={verticalListSortingStrategy}>
        <ul className="cards" ref={setNodeRef}>
          {list.cards.map((card) => (
            <SortableCard
              key={card.id}
              card={card}
              members={props.members}
              onOpen={() => props.onOpen(card.id)}
            />
          ))}
        </ul>
      </SortableContext>
      <AddForm
        label="New card title"
        button="Add"
        maxLength={limits.title}
        onAdd={(title) => change(() => api("POST", `/lists/${list.id}/cards`, { title }))}
      />
    </section>
  );
}

export function Lists(props: { board: BoardDetail; change: Change; onOpen: (cardId: number) => void }) {
  const { board, change } = props;
  // While a card is being dragged, the lists as they would be if it were dropped now.
  const [drag, setDrag] = useState<{ key: string; lists: ListWithCards[] }>();
  const lists = drag?.lists ?? board.lists;
  const dragged = lists.flatMap((l) => l.cards).find((c) => cardKey(c.id) === drag?.key);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // A short press, so that swiping still scrolls the board.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );

  function over({ active, over }: DragOverEvent) {
    if (!drag || !over) return;
    const from = listAt(drag.lists, String(active.id));
    const to = listAt(drag.lists, String(over.id));
    if (!from || !to || from === to) return;
    const card = from.cards.find((c) => cardKey(c.id) === active.id)!;
    let index = to.cards.findIndex((c) => cardKey(c.id) === over.id);
    const rect = active.rect.current.translated;
    if (index < 0) index = to.cards.length;
    else if (rect && rect.top > over.rect.top + over.rect.height / 2) index++;
    setDrag({
      key: drag.key,
      lists: drag.lists.map((list) => {
        if (list === from) return { ...list, cards: list.cards.filter((c) => c !== card) };
        if (list === to) return { ...list, cards: list.cards.toSpliced(index, 0, card) };
        return list;
      }),
    });
  }

  function end({ active, over }: DragEndEvent) {
    setDrag(undefined);
    if (!drag || !over) return;
    const to = listAt(drag.lists, String(active.id));
    if (!to) return;
    const from = to.cards.findIndex((c) => cardKey(c.id) === active.id);
    const card = to.cards[from]!;
    let position = to.cards.findIndex((c) => cardKey(c.id) === over.id);
    if (position < 0) position = from;
    const next = drag.lists.map((list) =>
      list === to ? { ...list, cards: arrayMove(list.cards, from, position) } : list,
    );
    const before = board.lists.find((l) => l.cards.some((c) => c.id === card.id));
    if (before?.id === to.id && before.cards.findIndex((c) => c.id === card.id) === position) return;
    void change(
      () => api("POST", `/cards/${card.id}/move`, { listId: to.id, position }),
      (b) => ({ ...b, lists: next }),
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={({ active }) => setDrag({ key: String(active.id), lists: board.lists })}
      onDragOver={over}
      onDragEnd={end}
      onDragCancel={() => setDrag(undefined)}
    >
      <div className={drag ? "lists sorting" : "lists"}>
        {lists.map((list) => (
          <Column
            key={list.id}
            list={list}
            count={lists.length}
            members={board.members}
            change={change}
            onOpen={props.onOpen}
          />
        ))}
        <div className="list new">
          <AddForm
            label="New list name"
            button="Add list"
            maxLength={limits.name}
            onAdd={(name) => change(() => api("POST", `/boards/${board.id}/lists`, { name }))}
          />
        </div>
      </div>
      <DragOverlay>
        {dragged && (
          // dnd-kit measures this outer box, so the tilt must be on an inner one:
          // a tilted box starts higher, and the arrow keys would go wrong.
          <div>
            <div className="card lifted">
              <CardFace card={dragged} members={board.members} />
            </div>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
