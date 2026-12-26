import type { BoardContents, Card, List, User } from '../shared/types.js';

/** The board with the card taken from its list and put at `position` in another, or the same. */
export function moveCard(board: BoardContents, cardId: number, listId: number, position: number): BoardContents {
  const card = board.lists.flatMap((list) => list.cards).find((c) => c.id === cardId);
  if (!card) return board;
  return {
    ...board,
    lists: board.lists.map((list) => {
      const cards = list.cards.filter((c) => c.id !== cardId);
      if (list.id === listId) cards.splice(position, 0, { ...card, listId });
      return { ...list, cards };
    }),
  };
}

/** The board with the card's fields replaced. Where it sits is left as it is. */
export function withCard(board: BoardContents, { listId, position, ...fields }: Card): BoardContents {
  return {
    ...board,
    lists: board.lists.map((list) => ({
      ...list,
      cards: list.cards.map((card) => (card.id === fields.id ? { ...card, ...fields } : card)),
    })),
  };
}

/** The board without the card, the others in its list numbered from 0 again. */
export function withoutCard(board: BoardContents, cardId: number): BoardContents {
  return {
    ...board,
    lists: board.lists.map((list) => ({
      ...list,
      cards: list.cards.filter((card) => card.id !== cardId).map((card, position) => ({ ...card, position })),
    })),
  };
}

/** The board with the user as a member, listed once even if this copy still had them. */
export function withMember(board: BoardContents, user: User): BoardContents {
  const listed = board.members.some((member) => member.id === user.id);
  return {
    ...board,
    members: listed ? board.members.map((member) => (member.id === user.id ? user : member)) : [...board.members, user],
  };
}

/** The board without the member, whose cards are no longer assigned. */
export function withoutMember(board: BoardContents, userId: number): BoardContents {
  return {
    ...board,
    members: board.members.filter((member) => member.id !== userId),
    lists: board.lists.map((list) => ({
      ...list,
      cards: list.cards.map((card) => (card.assigneeId === userId ? { ...card, assigneeId: null } : card)),
    })),
  };
}

/** The board with its lists in the order given, numbered from 0. */
function withLists(board: BoardContents, lists: BoardContents['lists']): BoardContents {
  return { ...board, lists: lists.map((list, position) => ({ ...list, position })) };
}

/** The board with the list put at `position`. */
export function moveList(board: BoardContents, listId: number, position: number): BoardContents {
  const list = board.lists.find((l) => l.id === listId);
  if (!list) return board;
  const lists = board.lists.filter((l) => l.id !== listId);
  lists.splice(position, 0, list);
  return withLists(board, lists);
}

export function withoutList(board: BoardContents, listId: number): BoardContents {
  return withLists(board, board.lists.filter((list) => list.id !== listId));
}

export function withListName(board: BoardContents, { id, name }: List): BoardContents {
  return { ...board, lists: board.lists.map((list) => (list.id === id ? { ...list, name } : list)) };
}
