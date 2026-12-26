// The shapes the API answers with, as in docs/design.md.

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
  /** A date such as `2027-03-01`. */
  dueDate: string | null;
  assigneeId: number | null;
  position: number;
}

export interface BoardContents extends Board {
  members: User[];
  lists: (List & { cards: Card[] })[];
}
