import {
  closestCenter,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DndContextProps,
} from "@dnd-kit/core";
import { useState } from "react";
import type { List } from "./api";
import { placeOf, withCardAt } from "./cardOrder";

/** The id under which a List takes Cards dropped on it. Cards go by their own ids, which are numbers. */
export const listDropId = (listId: number) => `list-${listId}`;

/**
 * The List is the one whose column the pointer is in, however far down, and the place in it is
 * that of the nearest Card. Outside every column there is nowhere to drop.
 */
const inColumns: CollisionDetection = (args) => {
  const { pointerCoordinates: pointer, droppableContainers, droppableRects } = args;
  const column = droppableContainers.find(({ id }) => {
    const rect = typeof id === "string" && droppableRects.get(id);
    return rect && pointer && pointer.x >= rect.left && pointer.x <= rect.right && pointer.y >= rect.top;
  });
  if (!column) return [];
  const cards = droppableContainers.filter(
    (each) => typeof each.id === "number" && each.data.current?.listId === column.data.current?.listId,
  );
  return cards.length ? closestCenter({ ...args, droppableContainers: cards }) : [{ id: column.id }];
};

/** Dragging Cards with a mouse, or with a finger that is first held still, so that a swipe scrolls. */
export function useCardDrag(lists: List[], onDrop: (cardId: number, listId: number, position: number) => void) {
  const [draggedId, setDraggedId] = useState<number>();
  // The Lists with the dragged Card in the one it is over, or undefined when not dragging.
  const [preview, setPreview] = useState<List[]>();
  const sensors = useSensors(
    // Less movement than this is a click, which opens the Card.
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  const shown = preview ?? lists;

  function end() {
    setDraggedId(undefined);
    setPreview(undefined);
  }

  const context: DndContextProps = {
    sensors,
    collisionDetection: inColumns,
    // Lists change size as a Card passes between them.
    measuring: { droppable: { strategy: MeasuringStrategy.Always } },
    onDragStart: ({ active }) => {
      setDraggedId(active.id as number);
      setPreview(lists);
    },
    // Moving within a List is shown by the sortable Cards themselves. Only changing List is done here.
    onDragOver: ({ active, over }) => {
      if (!over) return;
      const cardId = active.id as number;
      const listId: number = over.data.current!.listId;
      if (placeOf(shown, cardId)?.list.id === listId) return;
      const target = shown.find((list) => list.id === listId)!;
      let index = target.cards.length;
      if (typeof over.id === "number") {
        const top = active.rect.current.translated?.top ?? 0;
        const below = top > over.rect.top + over.rect.height / 2;
        index = placeOf(shown, over.id)!.index + (below ? 1 : 0);
      }
      setPreview(withCardAt(shown, cardId, listId, index));
    },
    onDragEnd: ({ active, over }) => {
      end();
      const cardId = active.id as number;
      const from = placeOf(lists, cardId);
      const reached = placeOf(shown, cardId);
      if (!over || !from || !reached) return;
      const position = typeof over.id === "number" ? placeOf(shown, over.id)!.index : reached.index;
      if (reached.list.id !== from.list.id || position !== from.index) onDrop(cardId, reached.list.id, position);
    },
    onDragCancel: end,
  };

  const place = draggedId === undefined ? undefined : placeOf(shown, draggedId);

  return { context, lists: shown, dragged: place?.list.cards[place.index] };
}
