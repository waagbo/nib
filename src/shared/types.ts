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

export interface List {
  id: number;
  name: string;
  position: number;
}

export interface Card {
  id: number;
  listId: number;
  title: string;
  description: string;
  dueDate: string | null;
  assigneeId: number | null;
  position: number;
}

export interface ListWithCards extends List {
  cards: Card[];
}

export interface BoardDetail extends Board {
  members: User[];
  lists: ListWithCards[];
}

export const limits = {
  name: 100,
  email: 254,
  passwordMin: 8,
  passwordMax: 200,
  title: 200,
  description: 10_000,
} as const;
