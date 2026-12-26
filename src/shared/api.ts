/** The API's types, used by both the server and the web app. See docs/design.md. */

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Board {
  id: string;
  name: string;
  ownerId: string;
}

export interface Card {
  id: string;
  listId: string;
  title: string;
  description: string;
  /** A date such as `2027-03-01`, or null. */
  dueDate: string | null;
  assigneeId: string | null;
  position: number;
}

export interface List {
  id: string;
  name: string;
  position: number;
}

export interface ListWithCards extends List {
  cards: Card[];
}

export interface BoardDetails extends Board {
  members: User[];
  lists: ListWithCards[];
}

export interface ApiError {
  error: string;
}
