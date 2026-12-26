export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Fired when the server says the session is over. */
export const loggedOut = "taskboard:logged-out";

export async function api<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check your connection and try again.");
  }
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    if (response.status === 401 && path !== "/login") window.dispatchEvent(new Event(loggedOut));
    const message = (data as { error?: string } | undefined)?.error;
    throw new ApiError(response.status, message ?? "Something went wrong");
  }
  return data as T;
}

export const message = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong";
