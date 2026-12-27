import type { BoardDetails, ListWithCards, MoveCardBody } from "../../shared/types.js";

export interface Move extends MoveCardBody {
  cardId: number;
}

export type Change =
  | ({ kind: "card"; title: string } & Move)
  | { kind: "list"; listId: number; position: number; name: string }
  | { kind: "deleteList"; listId: number; name: string }
  | { kind: "deleteCard"; cardId: number; listId: number; title: string }
  | { kind: "deleteBoard"; name: string }
  | { kind: "removeMember"; userId: number; name: string };

/** The board as it is shown before the server has answered. A deletion waits for the answer. */
export function applyPending(board: BoardDetails, change: Change): BoardDetails {
  if (change.kind === "card") return { ...board, lists: moveInLists(board.lists, change) };
  if (change.kind === "list") return { ...board, lists: moveList(board.lists, change.listId, change.position) };
  return board;
}

/** The board as the server has it after the change. */
export function applySaved(board: BoardDetails, change: Change): BoardDetails {
  if (change.kind === "deleteCard") {
    const lists = board.lists.map((list) => ({
      ...list,
      cards: numbered(list.cards.filter((card) => card.id !== change.cardId)),
    }));
    return { ...board, lists };
  }
  if (change.kind === "removeMember") {
    const lists = board.lists.map((list) => ({
      ...list,
      cards: list.cards.map((card) => (card.assigneeId === change.userId ? { ...card, assigneeId: null } : card)),
    }));
    return { ...board, members: board.members.filter((member) => member.id !== change.userId), lists };
  }
  if (change.kind !== "deleteList") return applyPending(board, change);
  return { ...board, lists: numbered(board.lists.filter((list) => list.id !== change.listId)) };
}

const numbered = <Item extends { position: number }>(items: Item[]) =>
  items.map((item, position) => ({ ...item, position }));

function moveList(lists: ListWithCards[], listId: number, position: number) {
  const list = lists.find((l) => l.id === listId);
  if (!list) return lists;
  const others = lists.filter((l) => l.id !== listId);
  others.splice(position, 0, list);
  return numbered(others);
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
