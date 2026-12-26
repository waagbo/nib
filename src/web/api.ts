export interface User { id: number; name: string; email: string }
export interface Board { id: number; name: string; ownerId: number }
export interface Card {
  id: number; listId: number; title: string; description: string; dueDate: string | null;
  assigneeId: number | null; position: number;
}
export type CardChanges = Partial<Pick<Card, 'title' | 'description' | 'dueDate' | 'assigneeId'>>;
export type ListChanges = Partial<Pick<List, 'name' | 'position'>>;
export interface List { id: number; name: string; position: number; cards: Card[] }
export interface FullBoard extends Board { members: User[]; lists: List[] }

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function api<T = void>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: object): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 204) return undefined as T;
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, answer.error ?? 'something went wrong');
  return answer as T;
}

/** Shows the error of a request. Without a session, the login screen replaces the Board. */
export function showError(error: unknown, onSessionEnd: (error: unknown) => void, show: (message: string) => void) {
  if (error instanceof ApiError && error.status === 401) onSessionEnd(error);
  else show((error as Error).message);
}
