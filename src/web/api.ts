/** A request that did not succeed. `status` is 0 when no answer came. */
export class RequestFailed extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Refused because there is no session. */
    readonly needsLogin = false,
  ) {
    super(message);
  }

  /** The server turned it down. Otherwise it may have been done, whatever went wrong. */
  get refused() {
    return this.status >= 400 && this.status < 500;
  }
}

/** The requests that change something. */
export type Method = 'POST' | 'PATCH' | 'DELETE';

/** Longer than the server allows itself, so its own error arrives first. */
const TIMEOUT_MS = 10_000;

/** Which login this is, counted from the page load. */
let loginNumber = 0;
let sessionEnded = () => {};

/** Called when the server says that the user is no longer logged in. */
export const whenSessionEnds = (listener: () => void) => void (sessionEnded = listener);

let userId: string | undefined;

/** Whom the requests are for, so that the server refuses them if the cookie is someone else's. */
export const requestsFor = (id: string | undefined) => void (userId = id);

/** A new login: what was asked before it says nothing about it. */
export const startNewLogin = () => void loginNumber++;

export async function request<T>(method: Method | 'GET', path: string, body?: unknown): Promise<T> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  const askedInLogin = loginNumber;
  try {
    const response = await fetch(path, {
      method,
      signal: abort.signal,
      headers: {
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(userId && { 'x-user-id': userId }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 204) return undefined as T;
    const json = await response.json().catch(() => undefined);
    if (abort.signal.aborted) throw new Error('timed out');
    if (response.ok && json !== undefined) return json as T;
    // For a login, 401 means a wrong email or password.
    const needsLogin = response.status === 401 && path !== '/api/login';
    if (needsLogin && askedInLogin === loginNumber) sessionEnded();
    const message = json?.error ?? 'The server gave an answer that could not be read.';
    throw new RequestFailed(response.status, message, needsLogin);
  } catch (error) {
    if (error instanceof RequestFailed) throw error;
    throw new RequestFailed(
      0,
      abort.signal.aborted ? 'The server did not answer in time.' : 'Could not reach the server.',
    );
  } finally {
    clearTimeout(timer);
  }
}
