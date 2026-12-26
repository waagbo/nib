import {
  closestCenter,
  closestCorners,
  pointerWithin,
  type CollisionDetection,
} from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import type { FullBoard } from '../shared/types';

export type Lists = FullBoard['lists'];

const isList = (id: unknown) => String(id).startsWith('list-');

/** The card under the pointer, or the list itself below its last card. */
export const collisions: CollisionDetection = (args) => {
  const list = pointerWithin(args).find((hit) => isList(hit.id));
  if (!list || !args.pointerCoordinates) return closestCorners(args);
  const listId = Number(String(list.id).slice(5));
  const cards = args.droppableContainers.filter(
    (c) => !isList(c.id) && c.data.current?.listId === listId,
  );
  const bottom = Math.max(...cards.map((c) => args.droppableRects.get(c.id)?.bottom ?? 0));
  if (!cards.length || args.pointerCoordinates.y > bottom) return [list];
  return closestCenter({ ...args, droppableContainers: cards });
};

export function locate(lists: Lists, cardId: number) {
  for (const list of lists) {
    const index = list.cards.findIndex((card) => card.id === cardId);
    if (index >= 0) return { listId: list.id, index };
  }
  return null;
}

/** Puts a card at an index in a list, and numbers both lists again. */
export function moveCard(lists: Lists, cardId: number, listId: number, index: number): Lists {
  const from = locate(lists, cardId);
  if (!from || !lists.some((list) => list.id === listId)) return lists;
  const card = lists.find((l) => l.id === from.listId)!.cards[from.index];
  return lists.map((list) => {
    if (list.id !== from.listId && list.id !== listId) return list;
    let cards = list.cards;
    if (list.id === from.listId && list.id === listId) {
      cards = arrayMove(cards, from.index, index);
    } else if (list.id === from.listId) {
      cards = cards.filter((c) => c.id !== cardId);
    } else {
      cards = [...cards.slice(0, index), { ...card, listId }, ...cards.slice(index)];
    }
    return { ...list, cards: cards.map((c, position) => ({ ...c, position })) };
  });
}
