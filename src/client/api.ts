export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let sessionEnded = () => {};

/** Called when a request finds that the login is gone. */
export function onSessionEnded(listener: () => void) {
  sessionEnded = listener;
}

export async function api<T = void>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "The server cannot be reached");
  }
  const answer = res.status === 204 ? undefined : await res.json().catch(() => undefined);
  if (res.ok) return answer as T;
  // A wrong password is a 401 too, and ends no session.
  if (res.status === 401 && url !== "/api/login") sessionEnded();
  throw new ApiError(res.status, answer?.error ?? "Something went wrong");
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong");
