import type { ApiError } from '../shared/api';

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let onSignedOut = () => {};
/** Called when any request finds that the session has ended. */
export function setSignedOutHandler(handler: () => void) {
  onSignedOut = handler;
}

export async function api<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: object): Promise<T> {
  const response = await fetch(path, {
    method,
    ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
  }).catch(() => {
    throw new RequestError(0, 'could not reach the server');
  });
  if (response.status === 204) return undefined as T;
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    // A failed login is a 401 too, but there is no session to lose.
    if (response.status === 401 && path !== '/api/login') onSignedOut();
    throw new RequestError(response.status, (answer as ApiError | null)?.error ?? 'something went wrong');
  }
  return answer as T;
}

export const message = (error: unknown) => (error instanceof Error ? error.message : 'something went wrong');
