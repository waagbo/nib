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
  /** In order. */
  cards: Card[];
}

export interface Card {
  id: number;
  listId: number;
  title: string;
  description: string;
  /** `YYYY-MM-DD` */
  dueDate: string | null;
  assigneeId: number | null;
  position: number;
}

/** A Board as opened, with what is on it. */
export interface OpenBoard extends Board {
  members: User[];
  /** In order. */
  lists: List[];
}

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let loginEnded = () => {};

/** Sets what happens when any request finds that the User is no longer logged in. */
export function onLoginEnded(listener: () => void) {
  loginEnded = listener;
}

export async function api<T>(method: string, path: string, body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body && { "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new RequestError(0, "Could not reach the server. Check your connection and try again.");
  }
  if (response.ok) return (response.status === 204 ? undefined : await response.json()) as T;

  // A 401 from logging in means a wrong password, not an ended login.
  if (response.status === 401 && path !== "/login") loginEnded();
  const answer = await response.json().catch(() => null);
  throw new RequestError(response.status, answer?.error ?? "Something went wrong");
}
