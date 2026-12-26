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
import { useRef, useState } from "react";
import type { List } from "./api";
import { placeOf, withCardAt } from "./cardOrder";

/** The id under which a List takes Cards dropped on it. Cards go by their own ids, which are numbers. */
export const listDropId = (listId: number) => `list-${listId}`;

/** How far below the Lists a Card can still be let go, in pixels. */
const slack = 64;

/**
 * The List is the one nearest to the pointer from side to side, so that the space between two
 * is not nowhere, and the place in it is that of the nearest Card. Beyond the Lists, above,
 * below or to either side, there is nowhere to drop.
 *
 * `reach` remembers how tall the tallest List was as the drag began. Lists change height as the
 * Card passes between them, which must not change what counts as below them.
 */
const amongLists = (reach: { current?: number }): CollisionDetection => (args) => {
  const { pointerCoordinates: pointer, droppableContainers, droppableRects } = args;
  const lists = droppableContainers.flatMap((each) => {
    const rect = typeof each.id === "string" ? droppableRects.get(each.id) : undefined;
    return rect ? [{ ...each, rect }] : [];
  });
  if (!pointer || !lists.length) return [];
  reach.current ??= Math.max(...lists.map(({ rect }) => rect.height));
  const top = Math.min(...lists.map(({ rect }) => rect.top));
  if (pointer.y < top || pointer.y > top + reach.current + slack) return [];
  if (pointer.x < Math.min(...lists.map(({ rect }) => rect.left))) return [];
  if (pointer.x > Math.max(...lists.map(({ rect }) => rect.right))) return [];
  const away = ({ rect }: (typeof lists)[number]) => Math.max(rect.left - pointer.x, pointer.x - rect.right, 0);
  const nearest = lists.reduce((best, each) => (away(each) < away(best) ? each : best));
  const cards = droppableContainers.filter(
    (each) => typeof each.id === "number" && each.data.current?.listId === nearest.data.current?.listId,
  );
  return cards.length ? closestCenter({ ...args, droppableContainers: cards }) : [{ id: nearest.id }];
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
  const reach = useRef<number>(undefined);

  function end() {
    setDraggedId(undefined);
    setPreview(undefined);
  }

  const context: DndContextProps = {
    sensors,
    collisionDetection: amongLists(reach),
    // Lists change size as a Card passes between them.
    measuring: { droppable: { strategy: MeasuringStrategy.Always } },
    onDragStart: ({ active }) => {
      reach.current = undefined;
      setDraggedId(active.id as number);
      setPreview(lists);
    },
    // Moving within a List is shown by the sortable Cards themselves. Only changing List is done here.
    onDragOver: ({ active, over }) => {
      // Off the Lists, the Card shows where it would stay if let go.
      if (!over) return setPreview(lists);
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
