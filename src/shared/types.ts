export interface User {
  id: number;
  name: string;
  email: string;
}

export interface Board {
  id: number;
  name: string;
  ownerId: number;
}

export interface Card {
  id: number;
  listId: number;
  title: string;
  description: string;
  /** A calendar date, YYYY-MM-DD. */
  dueDate: string | null;
  assigneeId: number | null;
  position: number;
}

export interface List {
  id: number;
  name: string;
  position: number;
}

export interface ListWithCards extends List {
  cards: Card[];
}

export interface BoardDetail extends Board {
  members: User[];
  lists: ListWithCards[];
}

export const LIMITS = {
  userName: 100,
  email: 254,
  passwordMin: 8,
  passwordMax: 200,
  boardName: 100,
  listName: 100,
  cardTitle: 200,
  description: 10_000,
} as const;
