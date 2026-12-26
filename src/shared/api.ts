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

/** The error for an invite to an email nobody has signed up with. It does not mean the board is gone. */
export const noSuchUser = 'no user with that email';

/** The error for a list that is not there, or not the user's to see. */
export const listNotFound = 'list not found';

/** The error for giving a card to someone who is not, or is no longer, on the board. */
export const notAMember = 'the assignee must be a member of the board';

/** The longest the name of a board or a list may be, in characters. */
export const maxName = 100;

/** The longest a card's texts may be, in characters (code points, not UTF-16 units). */
export const maxCardTitle = 500;
export const maxCardDescription = 10_000;

export interface ApiError {
  error: string;
}

/* Request bodies. */

export interface SignupBody {
  name: string;
  email: string;
  password: string;
}

export interface LoginBody {
  email: string;
  password: string;
}

export interface CreateBoardBody {
  name: string;
}

export interface UpdateBoardBody {
  name: string;
}

export interface InviteMemberBody {
  email: string;
}

export interface CreateListBody {
  name: string;
}

/** The fields to change; at least one. */
export type UpdateListBody = Partial<{ name: string; position: number }>;

export interface CreateCardBody {
  title: string;
  description?: string;
  dueDate?: string | null;
  assigneeId?: string | null;
}

/** The fields to change; at least one. */
export type UpdateCardBody = Partial<CreateCardBody>;

export interface MoveCardBody {
  listId: string;
  position: number;
}
