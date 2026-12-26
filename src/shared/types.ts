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

/** The body of `POST /api/cards/:id/move`. */
export interface MoveCardBody {
  listId: number;
  position: number;
}

export interface BoardDetails extends Board {
  members: User[];
  lists: ListWithCards[];
}
