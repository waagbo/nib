import type { List } from "./api.js";

/** The List a Card is in and its place there, counting from 0. */
export function placeOf(lists: List[], cardId: number) {
  for (const list of lists) {
    const position = list.cards.findIndex((card) => card.id === cardId);
    if (position >= 0) return { listId: list.id, position };
  }
  return undefined;
}

/** The Lists with one Card moved to a place in one of them. */
export function withCardMoved(lists: List[], cardId: number, listId: number, position: number) {
  const card = lists.flatMap((list) => list.cards).find((each) => each.id === cardId);
  if (!card) return lists;
  return lists.map((list) => {
    const cards = list.cards.filter((each) => each.id !== cardId);
    if (list.id === listId) cards.splice(position, 0, card);
    return { ...list, cards };
  });
}
