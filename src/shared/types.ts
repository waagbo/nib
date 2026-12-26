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

/** What a person fills in on a card. */
export interface CardFields {
  title: string;
  description: string;
  /** A date such as `2027-03-01`. */
  dueDate: string | null;
  assigneeId: number | null;
}

export interface Card extends CardFields {
  id: number;
  listId: number;
  position: number;
}

export interface BoardContents extends Board {
  members: User[];
  lists: (List & { cards: Card[] })[];
}
