export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** The login screen says enough about this one, so forms show nothing. */
export class LoginEnded extends ApiError {
  constructor() {
    super(401, "You are not logged in");
  }
}

let loggedOut = () => {};
export function onLoggedOut(handler: () => void) {
  loggedOut = handler;
}

export async function api<T = void>(method: string, path: string, body?: object): Promise<T> {
  let response: Response;
  let data: any;
  try {
    response = await fetch(path, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    data = response.status === 204 ? undefined : await response.json().catch(() => null);
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your connection and try again.");
  }
  // A 401 from logging in means a wrong password, not an ended login.
  if (response.status === 401 && path !== "/api/login") {
    loggedOut();
    throw new LoginEnded();
  }
  if (!response.ok) throw new ApiError(response.status, data?.error ?? "The request failed. Try again.");
  return data as T;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
export const statusOf = (error: unknown) => (error instanceof ApiError ? error.status : undefined);
