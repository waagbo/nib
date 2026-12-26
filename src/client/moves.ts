import type { BoardDetail, ListWithCards } from "../shared/types.js";

export interface Place { listIndex: number; cardIndex: number }

const numbered = <T extends { position: number }>(items: T[]) =>
  items.map((item, position) => (item.position === position ? item : { ...item, position }));

export function findCard(board: BoardDetail, cardId: number): Place | null {
  for (const [listIndex, list] of board.lists.entries()) {
    const cardIndex = list.cards.findIndex((card) => card.id === cardId);
    if (cardIndex >= 0) return { listIndex, cardIndex };
  }
  return null;
}

/** The board as it is once the card is at `position` in the list. */
export function withCardAt(board: BoardDetail, cardId: number, listId: number, position: number): BoardDetail {
  const from = findCard(board, cardId);
  if (!from || !board.lists.some((list) => list.id === listId)) return board;
  const card = board.lists[from.listIndex].cards[from.cardIndex];
  const lists = board.lists.map((list): ListWithCards => {
    const cards = list.cards.filter((other) => other.id !== cardId);
    if (list.id === listId) cards.splice(position, 0, { ...card, listId });
    return { ...list, cards: numbered(cards) };
  });
  return { ...board, lists };
}

export function withListAt(board: BoardDetail, listId: number, position: number): BoardDetail {
  const list = board.lists.find((other) => other.id === listId);
  if (!list) return board;
  const lists = board.lists.filter((other) => other.id !== listId);
  lists.splice(position, 0, list);
  return { ...board, lists: numbered(lists) };
}
