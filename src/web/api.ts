export interface User {
  id: number;
  name: string;
  email: string;
}

/** A failed request, with a message fit to show on screen. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    text = await response.text();
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    // Something between us and the server answered, such as a proxy's or Wi-Fi login page.
    throw new ApiError(response.status, "Something went wrong. Try again in a moment.");
  }
  if (!response.ok) {
    const message = (data as { error?: string } | undefined)?.error;
    throw new ApiError(response.status, message ?? "Something went wrong. Try again in a moment.");
  }
  return data as T;
}

export interface Board {
  id: number;
  name: string;
  ownerId: number;
}

/** A Board as opened, with everything on it. */
export interface BoardDetails extends Board {
  members: User[];
  lists: List[];
}

export interface List {
  id: number;
  name: string;
  position: number;
  cards: Card[];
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
