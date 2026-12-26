/** The one way the browser talks to the server, so that every screen meets errors the same way. */

import type { Board } from "../server/access.js";
import type { Card } from "../server/cards.js";
import type { List } from "../server/lists.js";
import type { User } from "../server/sessions.js";

export type { Board, Card, List, User };

export type CardChanges = Partial<Pick<Card, "title" | "description" | "dueDate" | "assigneeId">>;

export interface ListWithCards extends List {
  cards: Card[];
}

export interface BoardDetails extends Board {
  members: User[];
  lists: ListWithCards[];
}

export class ApiError extends Error {
  constructor(
    /** 0 when the server could not be reached. */
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let sessionEndedListener = () => {};

/** Called when a request finds that the login has ended. */
export function onSessionEnded(listener: () => void) {
  sessionEndedListener = listener;
}

async function request<T>(method: string, path: string, body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body && { "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your connection and try again.");
  }
  const data = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  // A success without JSON did not come from this server (a captive portal, a cut connection).
  if (response.ok && (data !== undefined || response.status === 204)) return data as T;
  // At log in, 401 means a wrong password, not an ended login.
  if (response.status === 401 && path !== "/login") sessionEndedListener();
  throw new ApiError(response.status, data?.error ?? "Something went wrong. Try again.");
}

export const api = {
  signUp: (input: { name: string; email: string; password: string }) => request<User>("POST", "/signup", input),
  logIn: (input: { email: string; password: string }) => request<User>("POST", "/login", input),
  logOut: () => request<void>("POST", "/logout"),
  me: () => request<User>("GET", "/me"),
  boards: () => request<Board[]>("GET", "/boards"),
  createBoard: (name: string) => request<Board>("POST", "/boards", { name }),
  board: (id: string) => request<BoardDetails>("GET", `/boards/${id}`),
  renameBoard: (id: string, name: string) => request<Board>("PATCH", `/boards/${id}`, { name }),
  deleteBoard: (id: string) => request<void>("DELETE", `/boards/${id}`),
  invite: (boardId: string, email: string) => request<User>("POST", `/boards/${boardId}/members`, { email }),
  removeMember: (boardId: string, userId: number) => request<void>("DELETE", `/boards/${boardId}/members/${userId}`),
  addList: (boardId: string, name: string) => request<List>("POST", `/boards/${boardId}/lists`, { name }),
  changeList: (listId: number, changes: { name?: string; position?: number }) =>
    request<List>("PATCH", `/lists/${listId}`, changes),
  deleteList: (listId: number) => request<void>("DELETE", `/lists/${listId}`),
  addCard: (listId: number, title: string) => request<Card>("POST", `/lists/${listId}/cards`, { title }),
  changeCard: (cardId: number, changes: CardChanges) => request<Card>("PATCH", `/cards/${cardId}`, changes),
  moveCard: (cardId: number, listId: number, position: number) =>
    request<Card>("POST", `/cards/${cardId}/move`, { listId, position }),
  deleteCard: (cardId: number) => request<void>("DELETE", `/cards/${cardId}`),
};

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
