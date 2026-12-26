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
  /** `YYYY-MM-DD`, or null. */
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
  name: 100,
  cardTitle: 200,
  description: 10_000,
  email: 254,
  passwordMin: 8,
  passwordMax: 1000,
} as const;
