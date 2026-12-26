import type { Card, FullBoard } from '../shared/types.js';

export interface Move {
  cardId: number;
  listId: number;
  position: number;
}

/** The board as it is after `move`. */
export function moveCard(board: FullBoard, { cardId, listId, position }: Move): FullBoard {
  const card = board.lists.flatMap((list) => list.cards).find((each) => each.id === cardId);
  if (!card || !board.lists.some((list) => list.id === listId)) return board;
  const numbered = (cards: Card[]) => cards.map((each, index) => ({ ...each, position: index }));
  return {
    ...board,
    lists: board.lists.map((list) => {
      const cards = list.cards.filter((each) => each.id !== cardId);
      if (list.id === listId) cards.splice(position, 0, { ...card, listId });
      return { ...list, cards: numbered(cards) };
    }),
  };
}
