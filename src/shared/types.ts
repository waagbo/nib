/** The shapes the API sends, as docs/design.md defines them. */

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

export interface FullBoard extends Board {
  members: User[];
  lists: ListWithCards[];
}
