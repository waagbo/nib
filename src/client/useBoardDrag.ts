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
import { inOrderOf } from "./listOrder";

/** The id a List is dragged by, and takes dropped Cards under. Cards go by their own ids, which are numbers. */
export const listDragId = (listId: number) => `list-${listId}`;

/** Tells a dragged or dropped-on List from a Card. */
const isListId = (id: string | number): id is string => typeof id === "string";

/** How far below the Lists a Card can still be let go, and above them too for a List, in pixels. */
const slack = 64;

/**
 * The List is the one nearest to the pointer from side to side, so that the space between two
 * is not nowhere. A dragged List takes that one's place. A dragged Card goes into it, at the
 * place of the nearest Card. Beyond the Lists, above,
 * below or to either side, there is nowhere to drop.
 *
 * `reach` remembers how tall the tallest List was as the drag began. Lists change height as the
 * Card passes between them, which must not change what counts as below them.
 */
const amongLists = (reach: { current?: number }): CollisionDetection => (args) => {
  const { pointerCoordinates: pointer, droppableContainers, droppableRects } = args;
  const lists = droppableContainers.flatMap((each) => {
    const rect = isListId(each.id) ? droppableRects.get(each.id) : undefined;
    return rect ? [{ ...each, rect }] : [];
  });
  if (!pointer || !lists.length) return [];
  reach.current ??= Math.max(...lists.map(({ rect }) => rect.height));
  const top = Math.min(...lists.map(({ rect }) => rect.top));
  // A List is held by its name, at its very top, so it easily drifts above.
  const above = isListId(args.active.id) ? slack : 0;
  if (pointer.y < top - above || pointer.y > top + reach.current + slack) return [];
  if (pointer.x < Math.min(...lists.map(({ rect }) => rect.left))) return [];
  if (pointer.x > Math.max(...lists.map(({ rect }) => rect.right))) return [];
  const away = ({ rect }: (typeof lists)[number]) => Math.max(rect.left - pointer.x, pointer.x - rect.right, 0);
  const nearest = lists.reduce((best, each) => (away(each) < away(best) ? each : best));
  if (isListId(args.active.id)) return [{ id: nearest.id }];
  const cards = droppableContainers.filter(
    (each) => !isListId(each.id) && each.data.current?.listId === nearest.data.current?.listId,
  );
  return cards.length ? closestCenter({ ...args, droppableContainers: cards }) : [{ id: nearest.id }];
};

/**
 * Dragging Cards and Lists with a mouse, or with a finger that is first held still, so that a
 * swipe scrolls.
 */
export function useBoardDrag(
  lists: List[],
  onDropCard: (cardId: number, listId: number, position: number) => void,
  onDropList: (listId: number, position: number) => void,
) {
  // A Card's id, or what a List takes Cards dropped on it under.
  const [draggedId, setDraggedId] = useState<number | string>();
  // The Lists with the dragged Card in the one it is over, or undefined when not dragging.
  const [preview, setPreview] = useState<List[]>();
  const sensors = useSensors(
    // Less movement than this is a click, which on a Card opens it.
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  // The Lists keep their present order, which a move that is being saved, or has failed, can change.
  const shown = preview ? inOrderOf(preview, lists) : lists;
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
      setDraggedId(active.id);
      // The sortable Lists show by themselves where a dragged List would go.
      if (!isListId(active.id)) setPreview(lists);
    },
    // Moving within a List is shown by the sortable Cards themselves. Only changing List is done here.
    onDragOver: ({ active, over }) => {
      if (isListId(active.id)) return;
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
      if (isListId(active.id)) {
        const from = lists.findIndex((list) => listDragId(list.id) === active.id);
        const to = lists.findIndex((list) => listDragId(list.id) === over?.id);
        if (from >= 0 && to >= 0 && from !== to) onDropList(lists[from]!.id, to);
        return;
      }
      const cardId = active.id as number;
      const from = placeOf(lists, cardId);
      const reached = placeOf(shown, cardId);
      if (!over || !from || !reached) return;
      const position = typeof over.id === "number" ? placeOf(shown, over.id)!.index : reached.index;
      if (reached.list.id !== from.list.id || position !== from.index) onDropCard(cardId, reached.list.id, position);
    },
    onDragCancel: end,
  };

  const place = typeof draggedId === "number" ? placeOf(shown, draggedId) : undefined;

  return {
    context,
    lists: shown,
    draggedCard: place?.list.cards[place.index],
    draggedList: shown.find((list) => listDragId(list.id) === draggedId),
  };
}
