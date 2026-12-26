export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let onExpired = () => {};

/** Called when a request that needed a login finds none. */
export function whenLoginExpires(listener: () => void) {
  onExpired = listener;
}

export async function api<T = void>(method: string, path: string, body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection.');
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    // For log in and sign up, 401 means a wrong password.
    if (response.status === 401 && path !== '/login') onExpired();
    throw new ApiError(response.status, data?.error ?? 'Something went wrong');
  }
  return data as T;
}

/** An expired login has its own dialog, so it needs no message. */
export const loginExpired = (error: unknown) => error instanceof ApiError && error.status === 401;

export const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong');
