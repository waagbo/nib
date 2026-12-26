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

/** What a member can edit on a card. */
export interface CardFields {
  title: string;
  description: string;
  dueDate: string | null;
  assigneeId: number | null;
}

export interface Card extends CardFields {
  id: number;
  listId: number;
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
