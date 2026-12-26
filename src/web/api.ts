export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let loggedOut = () => {};
/** Calls back when the server no longer knows the login. */
export const onLoggedOut = (listener: () => void) => void (loggedOut = listener);

export async function api<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  let answer: any;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    answer = response.status === 204 ? undefined : await response.json();
  } catch {
    throw new ApiError(0, 'The server did not answer. Check your connection and try again.');
  }
  if (response.status === 401 && !['/me', '/login', '/signup'].includes(path)) {
    loggedOut();
    throw new ApiError(401, 'You are logged out. Log in and try again.');
  }
  if (!response.ok) throw new ApiError(response.status, answer?.error ?? 'Something went wrong');
  return answer as T;
}

export const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong');
