import {
  closestCenter, DndContext, DragOverlay, MouseSensor, pointerWithin, TouchSensor, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from "@dnd-kit/core";
import {
  horizontalListSortingStrategy, SortableContext, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState, type ReactNode } from "react";
import type { Card, ListWithCards, User } from "../shared/types.js";
import { api } from "./api.js";
import styles from "./board.module.css";
import { CardFace } from "./CardFace.js";
import { findCard, withCardAt, withListAt } from "./moves.js";
import { keyOf, useMoving, type Item, type Moving } from "./useMoving.js";
import type { BoardState } from "./useBoard.js";
import { AddForm, DeleteButton, focusIfLost, RenameForm, useFocusBack, useSubmit } from "./ui.js";

/** A list is dropped among lists; a card on a card, or past the last card of a list. */
const collisions: CollisionDetection = (args) => {
  const only = (test: (item: Item) => boolean) =>
    args.droppableContainers.filter((container) => test(container.data.current as Item));
  if ((args.active.data.current as Item).kind === "list") {
    return closestCenter({ ...args, droppableContainers: only((item) => item.kind === "list") });
  }
  const under = pointerWithin(args);
  const kindOf = (hit: (typeof under)[number]) => (hit.data!.droppableContainer.data.current as Item).kind;
  const card = under.find((hit) => kindOf(hit) === "card");
  if (card) return [card];
  const list = under.find((hit) => kindOf(hit) === "list");
  if (!list) return [];
  // Between two cards, the nearest one; below them all, the list itself.
  const { listId } = list.data!.droppableContainer.data.current as { listId?: number } & Item;
  const cards = only((item) => item.kind === "card" && (item as Item & { listId: number }).listId === listId);
  const bottom = Math.max(...cards.map((c) => args.droppableRects.get(c.id)?.bottom ?? 0));
  return cards.length && args.pointerCoordinates!.y < bottom
    ? closestCenter({ ...args, droppableContainers: cards })
    : [list];
};

interface Shared {
  members: User[];
  today: string;
  state: BoardState;
  moving: Moving;
  onOpen(card: Card): void;
}

export function BoardLists({ state, today, onOpen, children }: {
  state: BoardState;
  today: string;
  onOpen(card: Card): void;
  /** What comes after the last list. */
  children: ReactNode;
}) {
  const board = state.board!;
  const moving = useMoving(state);
  const [dragged, setDragged] = useState<Item | null>(null);
  // Mouse drags after a few pixels; touch after a press and hold, so swiping still scrolls.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  const shared: Shared = { members: board.members, today, state, moving, onOpen };

  function onDragStart({ active }: DragStartEvent) {
    moving.begin();
    setDragged(active.data.current as Item);
  }

  /** The list and index that a card dropped on `over` goes to. */
  function cardTarget({ active, over }: DragOverEvent) {
    const current = state.latest.current!;
    const target = over!.data.current as Item;
    if (target.kind === "list") {
      const list = current.lists.find((l) => l.id === target.id);
      return list && { listId: list.id, index: list.cards.length };
    }
    const place = findCard(current, target.id);
    if (!place) return undefined;
    const rect = active.rect.current.translated;
    const below = rect && rect.top + rect.height / 2 > over!.rect.top + over!.rect.height / 2;
    return { listId: current.lists[place.listIndex].id, index: place.cardIndex, below };
  }

  // A card dragged into another list joins it at once, so that list makes room.
  function onDragOver(event: DragOverEvent) {
    const item = event.active.data.current as Item;
    if (item.kind !== "card" || !event.over) return;
    const current = state.latest.current!;
    const from = findCard(current, item.id);
    const to = cardTarget(event);
    if (!from || !to || current.lists[from.listIndex].id === to.listId) return;
    state.setBoard(withCardAt(current, item.id, to.listId, to.index + (to.below ? 1 : 0)));
  }

  function onDragEnd(event: DragEndEvent) {
    setDragged(null);
    const item = event.active.data.current as Item;
    const { over } = event;
    if (!over) return moving.cancel();
    const current = state.latest.current!;
    const target = over.data.current as Item;
    if (item.kind === "list") {
      const index = current.lists.findIndex((list) => list.id === target.id);
      state.setBoard(withListAt(current, item.id, index));
    } else if (keyOf(item) !== keyOf(target)) {
      const to = cardTarget(event);
      if (to) state.setBoard(withCardAt(current, item.id, to.listId, to.index));
    }
    moving.finish(item);
  }

  const draggedPlace = dragged?.kind === "card" ? findCard(board, dragged.id) : null;
  const draggedCard = draggedPlace && board.lists[draggedPlace.listIndex].cards[draggedPlace.cardIndex];

  return (
    <DndContext sensors={sensors} collisionDetection={collisions} onDragStart={onDragStart}
      onDragOver={onDragOver} onDragEnd={onDragEnd}
      onDragCancel={() => { setDragged(null); moving.cancel(); }}>
      <p role="status" className="visually-hidden">{moving.announcement}</p>
      <div className={styles.lists}>
        <SortableContext items={board.lists.map((list) => `list-${list.id}`)} strategy={horizontalListSortingStrategy}>
          {board.lists.map((list) => <BoardList key={list.id} list={list} {...shared} />)}
        </SortableContext>
        {children}
      </div>
      <DragOverlay>
        {draggedCard && (
          <div className={`${styles.card} ${styles.overlay}`}>
            <div className={styles.cardOpen}><CardFace card={draggedCard} members={board.members} today={today} /></div>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function BoardList({ list, members, today, state, moving, onOpen }: Shared & { list: ListWithCards }) {
  const [renaming, setRenaming] = useState(false);
  const renameButton = useFocusBack(renaming);
  const { error, submit } = useSubmit(state.recover);
  const sortable = useSortable({ id: `list-${list.id}`, data: { kind: "list", id: list.id, listId: list.id } });
  return (
    <section ref={sortable.setNodeRef} className={styles.list} aria-label={`List ${list.name}`}
      style={{ transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition,
        opacity: sortable.isDragging ? 0.6 : undefined }}>
      <div className={styles.listHeader}>
        {renaming ? (
          <RenameForm label="List name" initial={list.name} onError={state.recover} onDone={() => setRenaming(false)}
            onSave={async (name) => {
              await api("PATCH", `/api/lists/${list.id}`, { name });
              await state.reload();
            }} />
        ) : (
          <>
            {/* The name is what is dragged: the buttons' dialogs must not drag the list. */}
            <h2 {...sortable.listeners}>{list.name}</h2>
            <button type="button" className={`quiet ${styles.handle}`} aria-label={`Move list ${list.name}`}
              {...moving.handle({ kind: "list", id: list.id })}>⠿</button>
            <button type="button" ref={renameButton} className="quiet" aria-label={`Rename list ${list.name}`}
              onClick={() => setRenaming(true)}>Rename</button>
            <DeleteButton label="Delete" name={`Delete list ${list.name}`}
              question={`Delete the list “${list.name}” and its cards?`}
              onDelete={() => submit(async () => {
                await api("DELETE", `/api/lists/${list.id}`);
                await state.reload();
                focusIfLost();
              })} />
          </>
        )}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {list.cards.length === 0 && <p className={styles.empty}>No cards yet. Add the first one below.</p>}
      <ul className={styles.cards}>
        <SortableContext items={list.cards.map((card) => `card-${card.id}`)} strategy={verticalListSortingStrategy}>
          {list.cards.map((card) => (
            <CardItem key={card.id} card={card} members={members} today={today} moving={moving} onOpen={onOpen} />
          ))}
        </SortableContext>
      </ul>
      <AddForm label="New card title" button="Add card" onError={state.recover} onAdd={async (title) => {
        await api("POST", `/api/lists/${list.id}/cards`, { title });
        void state.reload();
      }} />
    </section>
  );
}

function CardItem({ card, members, today, moving, onOpen }: {
  card: Card;
  members: User[];
  today: string;
  moving: Moving;
  onOpen(card: Card): void;
}) {
  const sortable = useSortable({ id: `card-${card.id}`, data: { kind: "card", id: card.id, listId: card.listId } });
  return (
    <li ref={sortable.setNodeRef} className={styles.card} {...sortable.listeners}
      style={{ transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition,
        opacity: sortable.isDragging ? 0.4 : undefined }}>
      <button type="button" className={styles.cardOpen} aria-label={label(card, members, today)}
        onClick={() => onOpen(card)}>
        <CardFace card={card} members={members} today={today} />
      </button>
      <button type="button" className={`quiet ${styles.handle}`} aria-label={`Move card ${card.title}`}
        {...moving.handle({ kind: "card", id: card.id })}>⠿</button>
    </li>
  );
}

function label(card: Card, members: User[], today: string) {
  const who = members.find((member) => member.id === card.assigneeId);
  return [
    `Open card ${card.title}`,
    card.dueDate && `due ${card.dueDate}${card.dueDate < today ? ", overdue" : ""}`,
    who && `assigned to ${who.name}`,
  ].filter(Boolean).join(", ");
}
