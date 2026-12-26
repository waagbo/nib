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

/** The board as it will be after a move of a list. */
export function applyListMove(board: FullBoard, listId: number, position: number): FullBoard {
  const list = board.lists.find((l) => l.id === listId);
  if (!list) return board;
  const lists = board.lists.filter((l) => l !== list);
  lists.splice(position, 0, list);
  return { ...board, lists: lists.map((l, i) => ({ ...l, position: i })) };
}

/** The board as it will be after the deletion of a list. */
export function applyListDeletion(board: FullBoard, listId: number): FullBoard {
  const lists = board.lists.filter((l) => l.id !== listId);
  return { ...board, lists: lists.map((l, i) => ({ ...l, position: i })) };
}
