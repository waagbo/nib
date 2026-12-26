/** Dragging Cards and Lists: what can be dropped where, and the order shown from pick up until it is saved. */

import {
  closestCenter,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { useState } from "react";
import type { Card, ListWithCards } from "./api.js";

/** What each draggable says about itself. For a Card, `listId` is the List it is shown in. */
export type DragData = { type: "list"; listId: number } | { type: "card"; listId: number; cardId: number };

// Cards and Lists are numbered separately, so their ids need telling apart.
export const listDragId = (id: number) => `list-${id}`;
export const cardDragId = (id: number) => `card-${id}`;

const dataOf = (item: { data: { current?: object } }) => item.data.current as DragData;

/** A List lands on the nearest List. A Card lands in the List whose column the pointer is in. */
const collisionDetection: CollisionDetection = (args) => {
  const lists = args.droppableContainers.filter((each) => dataOf(each).type === "list");
  if (dataOf(args.active).type === "list") return closestCenter({ ...args, droppableContainers: lists });
  const pointer = args.pointerCoordinates;
  if (!pointer) return [];
  // A short List takes a drop as far down as the longest one reaches.
  const bottom = Math.max(...lists.map((each) => args.droppableRects.get(each.id)?.bottom ?? 0));
  const column = lists.find((each) => {
    const rect = args.droppableRects.get(each.id);
    return rect && pointer.x >= rect.left && pointer.x <= rect.right && pointer.y >= rect.top && pointer.y <= bottom;
  });
  // Outside every column, it stays where it is shown: a drop saves what is on the screen.
  if (!column) return [{ id: args.active.id }];
  const cards = args.droppableContainers.filter((each) => {
    const data = dataOf(each);
    return data.type === "card" && data.listId === dataOf(column).listId;
  });
  return cards.length ? closestCenter({ ...args, droppableContainers: cards }) : [{ id: column.id }];
};

const listWith = (lists: ListWithCards[], cardId: number) => lists.find((list) => list.cards.some((card) => card.id === cardId));

/** The Lists with this Card taken from where it is and put at `index` in the List `toListId`. */
function placeCard(lists: ListWithCards[], card: Card, toListId: number, index: number): ListWithCards[] {
  return lists.map((list) => {
    const cards = list.cards.filter((each) => each.id !== card.id);
    if (list.id === toListId) cards.splice(index, 0, card);
    return { ...list, cards };
  });
}

/** Letting go can also click what was pressed, which would open the Card. That click does nothing. */
function ignoreClickOfDrag() {
  const ignore = (event: Event) => event.preventDefault();
  // The next press or key starts something else. Escape only ends the drag, with the button still down.
  const stop = (event: Event) => {
    if (event instanceof KeyboardEvent && event.key === "Escape") return;
    window.removeEventListener("click", ignore, true);
    window.removeEventListener("pointerdown", stop, true);
    window.removeEventListener("keydown", stop, true);
  };
  window.addEventListener("click", ignore, true);
  window.addEventListener("pointerdown", stop, true);
  window.addEventListener("keydown", stop, true);
}

/** Each of these saves a drop, and answers when the Board shows what the server has. */
interface Moves {
  onMoveList: (list: ListWithCards, position: number) => Promise<unknown>;
  onMoveCard: (card: Card, listId: number, position: number) => Promise<unknown>;
}

export function useBoardDrag(lists: ListWithCards[], { onMoveList, onMoveCard }: Moves) {
  /** The order as dragged, from pick up until the move is saved or given up. */
  const [draft, setDraft] = useState<ListWithCards[]>();
  const [active, setActive] = useState<DragData>();
  const shown = draft ?? lists;

  const sensors = useSensors(
    // A click that does not travel still opens the Card.
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Press and hold. A finger that travels sooner is swiping, and scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  function onDragStart(event: DragStartEvent) {
    ignoreClickOfDrag();
    setActive(dataOf(event.active));
    setDraft(lists);
  }

  /** A Card dragged into another List joins it at once, so that the others there make room. */
  function onDragOver({ active, over }: DragOverEvent) {
    const dragged = dataOf(active);
    if (dragged.type !== "card" || !over) return;
    const target = dataOf(over);
    const from = listWith(shown, dragged.cardId)!;
    const to = shown.find((list) => list.id === target.listId)!;
    if (from === to) return;
    let index = to.cards.length;
    if (target.type === "card") {
      const top = active.rect.current.translated?.top ?? 0;
      const after = top > over.rect.top + over.rect.height / 2;
      index = to.cards.findIndex((card) => card.id === target.cardId) + (after ? 1 : 0);
    }
    setDraft(placeCard(shown, from.cards.find((card) => card.id === dragged.cardId)!, to.id, index));
  }

  function reset() {
    setActive(undefined);
    setDraft(undefined);
  }

  /** Shows the new order while it is being saved. */
  async function drop(order: ListWithCards[], save: () => Promise<unknown>) {
    setActive(undefined);
    setDraft(order);
    await save();
    setDraft(undefined);
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over) return reset();
    const dragged = dataOf(active);
    const target = dataOf(over);

    if (dragged.type === "list") {
      const from = lists.findIndex((list) => list.id === dragged.listId);
      const to = lists.findIndex((list) => list.id === target.listId);
      if (from === to) return reset();
      return void drop(arrayMove(lists, from, to), () => onMoveList(lists[from]!, to));
    }

    const list = listWith(shown, dragged.cardId)!;
    const at = list.cards.findIndex((card) => card.id === dragged.cardId);
    const card = list.cards[at]!;
    const overAt = target.type === "card" ? list.cards.findIndex((each) => each.id === target.cardId) : -1;
    const index = overAt < 0 ? at : overAt;
    const before = listWith(lists, card.id)!;
    if (before.id === list.id && before.cards.findIndex((each) => each.id === card.id) === index) return reset();
    void drop(placeCard(shown, card, list.id, index), () => onMoveCard(card, list.id, index));
  }

  return {
    shown,
    active,
    context: {
      sensors,
      collisionDetection,
      // Slower and nearer the edge than usual: on a phone, the next List starts close to the edge.
      autoScroll: { threshold: { x: 0.12, y: 0.2 }, acceleration: 3 },
      onDragStart,
      onDragOver,
      onDragEnd,
      onDragCancel: reset,
    },
  };
}
