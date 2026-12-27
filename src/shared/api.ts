/** The shapes of the API in docs/design.md, shared by the server and the web app. */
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

export interface List {
  id: string;
  name: string;
  position: number;
}

export interface Card {
  id: string;
  listId: string;
  title: string;
  description: string;
  dueDate: string | null;
  assigneeId: string | null;
  position: number;
}

/** What the members of a board set on a card. */
export type CardFields = Pick<Card, 'title' | 'description' | 'dueDate' | 'assigneeId'>;

export interface BoardContents extends Board {
  members: User[];
  lists: (List & { cards: Card[] })[];
}

export interface ApiError {
  error: string;
}
