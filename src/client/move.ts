import { arrayMove } from '@dnd-kit/sortable';
import type { BoardDetail } from '../shared/types';

export function moveList(board: BoardDetail, listId: number, to: number): BoardDetail {
  const from = board.lists.findIndex((list) => list.id === listId);
  return from < 0 ? board : { ...board, lists: arrayMove(board.lists, from, to) };
}

/** Puts a card at position `to` of a list, taking it out of wherever it was. */
export function moveCard(board: BoardDetail, cardId: number, listId: number, to: number): BoardDetail {
  const card = board.lists.flatMap((list) => list.cards).find((c) => c.id === cardId);
  if (!card || !board.lists.some((list) => list.id === listId)) return board;
  return {
    ...board,
    lists: board.lists.map((list) => {
      const cards = list.cards.filter((c) => c.id !== cardId);
      if (list.id === listId) cards.splice(to, 0, { ...card, listId });
      return { ...list, cards };
    }),
  };
}
