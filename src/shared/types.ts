export type User = { id: number; name: string; email: string };
export type Board = { id: number; name: string; ownerId: number };
export type Card = {
  id: number;
  listId: number;
  title: string;
  description: string;
  dueDate: string | null;
  assigneeId: number | null;
  position: number;
};
export type List = { id: number; name: string; position: number };
export type FullBoard = Board & { members: User[]; lists: (List & { cards: Card[] })[] };
