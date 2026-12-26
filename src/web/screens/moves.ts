import type { BoardDetails, ListWithCards } from "../../shared/types.js";

export interface Move {
  cardId: number;
  listId: number;
  position: number;
}

/** The board as the server will have it after the move. */
export function applyMove(board: BoardDetails, move: Move): BoardDetails {
  return { ...board, lists: moveInLists(board.lists, move) };
}

export function moveInLists(lists: ListWithCards[], { cardId, listId, position }: Move): ListWithCards[] {
  const card = lists.flatMap((list) => list.cards).find((c) => c.id === cardId);
  if (!card || !lists.some((list) => list.id === listId)) return lists;
  return lists.map((list) => {
    const cards = list.cards.filter((c) => c.id !== cardId);
    if (list.id === listId) cards.splice(position, 0, { ...card, listId });
    return { ...list, cards: cards.map((c, index) => ({ ...c, position: index })) };
  });
}
