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
  /** `2027-03-01`, or null. */
  dueDate: string | null;
  assigneeId: number | null;
  position: number;
}

export interface List {
  id: number;
  name: string;
  position: number;
}

export interface BoardContents extends Board {
  members: User[];
  lists: (List & { cards: Card[] })[];
}
