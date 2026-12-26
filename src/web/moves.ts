import type { FullBoard, MoveBody } from '../shared/api';

/** The board as it will be after a move. */
export function applyMove(board: FullBoard, cardId: number, { listId, position }: MoveBody): FullBoard {
  const card = board.lists.flatMap((list) => list.cards).find((c) => c.id === cardId);
  if (!card) return board;
  return {
    ...board,
    lists: board.lists.map((list) => {
      const cards = list.cards.filter((c) => c.id !== cardId);
      if (list.id === listId) cards.splice(position, 0, { ...card, listId });
      return { ...list, cards: cards.map((c, i) => ({ ...c, position: i })) };
    }),
  };
}
