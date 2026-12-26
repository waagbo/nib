import type { List } from './types.ts';

/** The lists as they are with the card at that place. */
export function moveCard(lists: List[], cardId: number, listId: number, index: number): List[] {
  const card = lists.flatMap((list) => list.cards).find((c) => c.id === cardId);
  if (!card) return lists;
  return lists.map((list) => {
    const cards = list.cards.filter((c) => c.id !== cardId);
    if (list.id === listId) cards.splice(index, 0, { ...card, listId });
    return { ...list, cards };
  });
}
