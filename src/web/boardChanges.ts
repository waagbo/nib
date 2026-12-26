/** The board as it is after a change, to show it before the server is asked for the board again. */
import type { Card, FullBoard, ListWithCards } from '../shared/types.js';

/** The board with `change` made to one card. */
export function withCard(board: FullBoard, cardId: number, change: Partial<Card>): FullBoard {
  const lists = board.lists.map((list) => ({
    ...list,
    cards: list.cards.map((card) => (card.id === cardId ? { ...card, ...change } : card)),
  }));
  return { ...board, lists };
}

export function withoutCard(board: FullBoard, cardId: number): FullBoard {
  const lists = board.lists.map((list) => ({ ...list, cards: list.cards.filter((card) => card.id !== cardId) }));
  return { ...board, lists };
}

export function withListName(board: FullBoard, listId: number, name: string): FullBoard {
  return { ...board, lists: board.lists.map((list) => (list.id === listId ? { ...list, name } : list)) };
}

/** The board with these lists, in this order. */
const withLists = (board: FullBoard, lists: ListWithCards[]): FullBoard => ({
  ...board,
  lists: lists.map((list, position) => ({ ...list, position })),
});

export function withListAt(board: FullBoard, listId: number, position: number): FullBoard {
  const moved = board.lists.find((list) => list.id === listId);
  if (!moved) return board;
  const lists = board.lists.filter((list) => list !== moved);
  lists.splice(position, 0, moved);
  return withLists(board, lists);
}

export const withoutList = (board: FullBoard, listId: number) =>
  withLists(board, board.lists.filter((list) => list.id !== listId));
