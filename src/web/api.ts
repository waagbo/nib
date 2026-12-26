export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let loginExpired = () => {};

export function onLoginExpired(handler: () => void) {
  loginExpired = handler;
}

export async function api<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server');
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    // A 401 from logging in means a wrong password, not an expired login.
    if (response.status === 401 && path !== '/login' && path !== '/me') loginExpired();
    throw new ApiError(response.status, data?.error ?? 'Something went wrong');
  }
  return data as T;
}

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong';
