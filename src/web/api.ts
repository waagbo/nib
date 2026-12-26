/** Requests to the server. Each gives up after 10 seconds. */

const TIMEOUT_MS = 10_000;

export class ApiError extends Error {
  /** `status` is 0 when there was no answer. */
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let onSessionEnd = () => {};

/** `handler` is called when the server no longer accepts the session. */
export function whenSessionEnds(handler: () => void) {
  onSessionEnd = handler;
}

export async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  let answer: unknown;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    answer = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  } catch {
    throw new ApiError(0, controller.signal.aborted ? 'The server did not answer in time.' : 'The server cannot be reached.');
  } finally {
    clearTimeout(timer);
  }
  if (response.ok) return answer as T;
  // A 401 from logging in means a wrong password, not an ended session.
  if (response.status === 401 && path !== '/api/login') onSessionEnd();
  const message = (answer as { error?: string } | undefined)?.error;
  throw new ApiError(response.status, message ?? 'Something went wrong.');
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');
