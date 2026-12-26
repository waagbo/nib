import { closestCenter, pointerWithin, type CollisionDetection, type DragEndEvent } from '@dnd-kit/core';
import type { FullBoard, MoveBody } from '../shared/api';

export const listDropId = (listId: number) => `list-${listId}`;

export type DropData = { type: 'card' | 'list'; listId: number };

const dataOf = (entry: { data: { current?: unknown } }) => entry.data.current as DropData;

/**
 * First finds the list below the pointer, then the closest card in that list.
 * Below the last card, the target is the list itself.
 */
export const collisionDetection: CollisionDetection = (args) => {
  const lists = args.droppableContainers.filter((c) => dataOf(c).type === 'list');
  const [hit] = pointerWithin({ ...args, droppableContainers: lists });
  if (!hit || !args.pointerCoordinates) return [];
  const listId = dataOf(args.droppableContainers.find((c) => c.id === hit.id)!).listId;
  const cards = args.droppableContainers.filter((c) => dataOf(c).type === 'card' && dataOf(c).listId === listId);
  const bottom = Math.max(...cards.map((c) => args.droppableRects.get(c.id)?.bottom ?? 0));
  if (cards.length === 0 || args.pointerCoordinates.y > bottom) return [hit];
  return closestCenter({ ...args, droppableContainers: cards });
};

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
