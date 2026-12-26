import {
  closestCenter,
  pointerWithin,
  type ClientRect,
  type CollisionDetection,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import type { FullBoard, MoveBody } from '../shared/api';

export const listDropId = (listId: number) => `list-${listId}`;

export type DropData = { type: 'card' | 'list'; listId: number };

const centreOf = ({ left, top, width, height }: ClientRect) => ({ x: left + width / 2, y: top + height / 2 });

const dataOf = (entry: { data: { current?: unknown } }) => entry.data.current as DropData;

/**
 * First finds the list below the pointer, then the closest card in that list.
 * Below the last card, the target is the list itself. A drag with the keyboard
 * has no pointer, so the middle of the dragged card takes its place.
 */
export const collisionDetection: CollisionDetection = (args) => {
  const lists = args.droppableContainers.filter((c) => dataOf(c).type === 'list');
  const pointer = args.pointerCoordinates ?? centreOf(args.collisionRect);
  const [hit] = pointerWithin({ ...args, pointerCoordinates: pointer, droppableContainers: lists });
  if (!hit) return [];
  const listId = dataOf(args.droppableContainers.find((c) => c.id === hit.id)!).listId;
  const cards = args.droppableContainers.filter((c) => dataOf(c).type === 'card' && dataOf(c).listId === listId);
  const bottom = Math.max(...cards.map((c) => args.droppableRects.get(c.id)?.bottom ?? 0));
  if (cards.length === 0 || pointer.y > bottom) return [hit];
  return closestCenter({ ...args, droppableContainers: cards });
};

/**
 * Moves a card that the keyboard picked up: up and down by one place, and left
 * and right to the next list. It puts the card where `collisionDetection` and
 * `moveForDrop` read the wanted place.
 *
 * The drag library keeps the function that it got at the start of a drag. Thus
 * the function asks for the board, which can load again during the drag.
 */
export function keyboardCoordinates(currentBoard: () => FullBoard): KeyboardCoordinateGetter {
  return (event, { currentCoordinates, context: { active, over, collisionRect, droppableRects } }) => {
    const step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.code];
    if (!step) return;
    // Also at an end of the board, or with no target, the page must not scroll.
    event.preventDefault();
    if (!active || !over || !collisionRect) return;
    const board = currentBoard();

    const from = dataOf(active).listId;
    const listIndex = board.lists.findIndex((list) => list.id === dataOf(over).listId);
    const list = board.lists[listIndex + step[0]!];
    if (!list) return;
    // A card can take each place of its own list, and in a different list also the place after the last.
    const last = list.id === from ? list.cards.length - 1 : list.cards.length;
    const overIndex = board.lists[listIndex]!.cards.findIndex((card) => card.id === over.id);
    const current = overIndex === -1 ? board.lists[listIndex]!.cards.length : overIndex;
    const position = Math.min(Math.max(current + step[1]!, 0), last);

    const listRect = droppableRects.get(listDropId(list.id));
    const card = list.cards[position];
    const cardRect = card && droppableRects.get(card.id);
    const lastRect = droppableRects.get(list.cards.at(-1)?.id ?? '');
    if (!listRect) return;
    // In a different list, a card a little above the middle of another one goes before it.
    /** Where the middle of the dragged card must go. */
    const targetY = cardRect
      ? cardRect.top + cardRect.height / (list.id === from ? 2 : 4)
      : lastRect
        ? lastRect.bottom + 4
        : listRect.top + listRect.height / 2;

    const centre = centreOf(collisionRect);
    return {
      x: currentCoordinates.x + centreOf(listRect).x - centre.x,
      y: currentCoordinates.y + targetY - centre.y,
    };
  };
}

/** The move that a drop asks for, or null when the card stays where it was. */
export function moveForDrop(board: FullBoard, { active, over }: DragEndEvent): MoveBody | null {
  if (!over) return null;
  const from = dataOf(active).listId;
  const { type, listId } = dataOf(over);
  const target = board.lists.find((list) => list.id === listId);
  if (!target) return null;
  const others = target.cards.filter((card) => card.id !== active.id);
  const current = target.cards.findIndex((card) => card.id === active.id);

  let position = others.length;
  if (type === 'card') {
    position = target.cards.findIndex((card) => card.id === over.id);
    // In a different list, the lower half of a card means "after this card".
    const dragged = active.rect.current.translated;
    if (from !== listId && dragged && dragged.top + dragged.height / 2 > over.rect.top + over.rect.height / 2) {
      position++;
    }
  }
  return from === listId && position === current ? null : { listId, position };
}
