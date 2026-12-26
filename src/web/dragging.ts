import {
  closestCenter,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useState } from "react";
import { api, type List } from "./api.js";
import { placeOf, withCardMoved } from "./arrangement.js";

/** What a List is known as when dragging. Cards go by their ids, which are numbers. */
export const listDropId = (listId: number) => `list-${listId}`;

/** Dragging Cards within and between Lists. */
export function useCardDragging(saved: List[], change: (request: () => Promise<unknown>) => Promise<boolean>) {
  // The Lists as the drag has them, from picking a Card up until the Board shows where it went.
  const [arrangement, setArrangement] = useState<List[]>();
  const [draggedId, setDraggedId] = useState<number>();
  const lists = arrangement ?? saved;

  // Mouse and touch apart: a mouse drags once it moves, a finger only after holding still, so swipes scroll.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );

  /** The List under the pointer, then the nearest of its Cards, so that an empty List can be dropped on. */
  const collisionDetection: CollisionDetection = (args) => {
    const under = pointerWithin(args);
    const hits = under.length ? under : rectIntersection(args);
    const list = lists.find((each) => hits.some((hit) => hit.id === listDropId(each.id)));
    if (!list?.cards.length) return hits;
    const cards = args.droppableContainers.filter((container) => list.cards.some((card) => card.id === container.id));
    return closestCenter({ ...args, droppableContainers: cards });
  };

  /** The place in `lists` that dragging over `over` means. */
  function target({ active, over }: DragOverEvent | DragEndEvent) {
    if (!over) return undefined;
    const list = lists.find((each) => listDropId(each.id) === over.id);
    if (list) return { listId: list.id, position: list.cards.length };
    const place = placeOf(lists, over.id as number);
    const dragged = active.rect.current.translated;
    if (!place || placeOf(lists, active.id as number)?.listId === place.listId) return place;
    // Coming from another List, past the middle of a Card means after it.
    const after = dragged && dragged.top > over.rect.top + over.rect.height / 2;
    return { ...place, position: place.position + (after ? 1 : 0) };
  }

  function end() {
    setDraggedId(undefined);
    setArrangement(undefined);
  }

  function onDragStart({ active }: DragStartEvent) {
    setDraggedId(active.id as number);
    setArrangement(saved);
  }

  // Moves the Card into the List it is over, so that List makes room. Within a List, dnd-kit does that.
  function onDragOver(event: DragOverEvent) {
    const cardId = event.active.id as number;
    const to = target(event);
    if (!to || placeOf(lists, cardId)?.listId === to.listId) return;
    setArrangement(withCardMoved(lists, cardId, to.listId, to.position));
  }

  async function onDragEnd(event: DragEndEvent) {
    const cardId = event.active.id as number;
    // Over the List itself, the Card stays where it has got to.
    const to = event.over && String(event.over.id).startsWith("list-") ? placeOf(lists, cardId) : target(event);
    const from = placeOf(saved, cardId);
    if (!to || (from?.listId === to.listId && from.position === to.position)) return end();
    setDraggedId(undefined);
    setArrangement(withCardMoved(lists, cardId, to.listId, to.position));
    await change(() => api("POST", `/api/cards/${cardId}/move`, to));
    setArrangement(undefined);
  }

  return {
    lists,
    draggedId,
    context: { sensors, collisionDetection, onDragStart, onDragOver, onDragEnd, onDragCancel: end },
  };
}
