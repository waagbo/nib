/** The types of the API, which the server and the web app share. */

export interface User {
  id: number;
  name: string;
  email: string;
}

export interface SignupBody {
  name: string;
  email: string;
  password: string;
}

export interface LoginBody {
  email: string;
  password: string;
}

export interface ErrorBody {
  error: string;
}

export interface Board {
  id: number;
  name: string;
  ownerId: number;
}

export interface List {
  id: number;
  name: string;
  /** Counts from 0. */
  position: number;
}

export interface Card {
  id: number;
  listId: number;
  title: string;
  description: string;
  /** A calendar date such as `2027-03-01`, without a time zone. */
  dueDate: string | null;
  /** The id of the assigned member. */
  assigneeId: number | null;
  /** Counts from 0. */
  position: number;
}

export interface ListWithCards extends List {
  cards: Card[];
}

/** A board with everything on it. Lists and cards are in order. */
export interface FullBoard extends Board {
  members: User[];
  lists: ListWithCards[];
}

export interface RenameBoardBody {
  name: string;
}

/** The fields of a list to change. A field that is absent stays as it is. */
export interface PatchListBody {
  name?: string;
  /** Counts from 0. A position past the last list means last. */
  position?: number;
}

/** The fields of a card to change. A field that is absent stays as it is. */
export interface PatchCardBody {
  title?: string;
  description?: string;
  /** Null removes the due date. */
  dueDate?: string | null;
  /** Null removes the assigned member. */
  assigneeId?: number | null;
}

/** A new card. It must have a title. */
export type CreateCardBody = PatchCardBody & { title: string };

export interface InviteBody {
  email: string;
}

export interface MoveBody {
  listId: number;
  position: number;
}
