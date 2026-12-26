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

export interface MoveBody {
  listId: number;
  position: number;
}
