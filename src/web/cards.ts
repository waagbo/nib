import type { Card, FullBoard } from "../shared/types";

export const findList = (board: FullBoard, cardId: number) =>
  board.lists.find((list) => list.cards.some((card) => card.id === cardId));

/** The board with one card taken out and put into a list at a position. */
export function moveCard(board: FullBoard, cardId: number, listId: number, position: number): FullBoard {
  const card = findList(board, cardId)?.cards.find((c) => c.id === cardId);
  if (!card) return board;
  return {
    ...board,
    lists: board.lists.map((list) => {
      const cards: Card[] = list.cards.filter((c) => c.id !== cardId);
      if (list.id === listId) cards.splice(position, 0, { ...card, listId });
      return { ...list, cards };
    }),
  };
}

function today(): string {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** Whether a due date lies before today, where the reader is. */
export const isOverdue = (dueDate: string) => dueDate < today();

export function formatDate(dueDate: string): string {
  const [year, month, day] = dueDate.split("-").map(Number) as [number, number, number];
  const date = new Date(2000, month - 1, day);
  date.setFullYear(year);
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: year === new Date().getFullYear() ? undefined : "numeric",
  });
}
