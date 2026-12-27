export class ApiError extends Error {
  constructor(
    /** 0 when no answer came. */
    readonly status: number,
    message: string,
    /** A change was asked for, and nothing says whether it was saved. */
    readonly maybeSaved: boolean,
  ) {
    super(message);
  }
}

const timeoutMs = 20_000;

/** Counts logins and logouts, so that a late answer is not taken for the new session's. */
let sessionChanges = 0;
let reportSessionEnd = () => {};

export const noteSessionChange = () => void sessionChanges++;

/** Calls `listener` when the server says that nobody is logged in. */
export function onSessionEnd(listener: () => void) {
  reportSessionEnd = listener;
  return () => void (reportSessionEnd = () => {});
}

export async function api<Result>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<Result> {
  const changes = method !== "GET";
  const changesBefore = sessionChanges;
  const abort = new AbortController();
  // Not `AbortSignal.timeout`, which a test's fake clock cannot move.
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: abort.signal,
    });
    data = response.status === 204 ? undefined : await response.json();
  } catch {
    throw new ApiError(0, "Cannot reach the server.", changes);
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    // On login, 401 means a wrong password.
    if (response.status === 401 && path !== "/api/login" && changesBefore === sessionChanges) reportSessionEnd();
    const { error, maybeSaved } = data as { error?: string; maybeSaved?: boolean };
    // Our 503 says so itself when it does not know. Other server errors cannot.
    const unknown = maybeSaved === true || (response.status >= 500 && response.status !== 503);
    throw new ApiError(response.status, error ?? "Something went wrong.", changes && unknown);
  }
  return data as Result;
}
