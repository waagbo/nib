import type { BoardContents, Card } from "../shared/types";

export type Lists = BoardContents["lists"];

export const findCard = (lists: Lists, id: number): Card | undefined =>
  lists.flatMap((list) => list.cards).find((card) => card.id === id);

/** The lists with one card at another place. */
export function moveCard(lists: Lists, cardId: number, listId: number, position: number): Lists {
  const moving = findCard(lists, cardId);
  if (!moving) return lists;
  return lists.map((list) => {
    const cards = list.cards.filter((card) => card.id !== cardId);
    if (list.id === listId) cards.splice(position, 0, { ...moving, listId });
    return { ...list, cards };
  });
}
