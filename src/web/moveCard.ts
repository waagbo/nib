import type { FullBoard } from '../shared/types';

export type Lists = FullBoard['lists'];

/** The lists as they are once the card is at that position of that list. */
export function moveCard(lists: Lists, cardId: number, listId: number, position: number): Lists {
  const card = lists.flatMap((list) => list.cards).find((card) => card.id === cardId);
  if (!card) return lists;
  return lists.map((list) => {
    const cards = list.cards.filter((other) => other.id !== cardId);
    if (list.id === listId) cards.splice(position, 0, { ...card, listId });
    return { ...list, cards };
  });
}
