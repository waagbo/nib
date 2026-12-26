export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let onLoggedOut = () => {};
/** Called when the server says the session is gone. */
export const setLoggedOutHandler = (handler: () => void) => {
  onLoggedOut = handler;
};

export async function request<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection.');
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && path !== '/login') onLoggedOut();
    throw new ApiError(response.status, data?.error ?? `The request failed (${response.status})`);
  }
  return data as T;
}

export const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));
