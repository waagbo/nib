import type { List } from "./api";

/** The List that holds the Card, and where in it the Card is. */
export function placeOf(lists: List[], cardId: number) {
  for (const list of lists) {
    const index = list.cards.findIndex((card) => card.id === cardId);
    if (index >= 0) return { list, index };
  }
}

/** The Lists with the Card moved to this place, and positions to match. */
export function withCardAt(lists: List[], cardId: number, listId: number, index: number): List[] {
  const from = placeOf(lists, cardId);
  if (!from || !lists.some((list) => list.id === listId)) return lists;
  const card = from.list.cards[from.index]!;
  return lists.map((list) => {
    if (list !== from.list && list.id !== listId) return list;
    const cards = list.cards.filter((each) => each.id !== cardId);
    if (list.id === listId) cards.splice(index, 0, { ...card, listId });
    return { ...list, cards: cards.map((each, position) => ({ ...each, position })) };
  });
}
