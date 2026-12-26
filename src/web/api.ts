/** Requests to the server. Each gives up after 10 seconds. */

const TIMEOUT_MS = 10_000;

export class ApiError extends Error {
  /** `status` is 0 when there was no complete answer. */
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

export async function request<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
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
    if (response.status !== 204) {
      answer = await response.json().catch((error: unknown) => {
        // An error answer need not be JSON; its status says enough. A success has to arrive whole.
        if (!response.ok && !controller.signal.aborted) return undefined;
        throw error;
      });
    }
  } catch (error) {
    if (controller.signal.aborted) throw new ApiError(0, 'The server did not answer in time.');
    if (error instanceof SyntaxError) throw new ApiError(0, 'The answer of the server could not be read.');
    throw new ApiError(0, 'The server cannot be reached.');
  } finally {
    clearTimeout(timer);
  }
  if (response.ok) return answer as T;
  // A 401 from logging in means a wrong password, not an ended session.
  if (response.status === 401 && path !== '/api/login') onSessionEnd();
  const message = (answer as { error?: string } | undefined)?.error;
  throw new ApiError(response.status, message ?? 'Something went wrong.');
}

/** True when a change may have been saved: there was no answer, or the server failed. */
export const outcomeUnknown = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status >= 500);

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

/** What to say when `subject`, such as "the card", may or may not have been changed. */
export function failureOf(subject: string, done: string, error: unknown): string {
  const what = outcomeUnknown(error)
    ? `It is not known whether ${subject} was ${done}.`
    : `${subject[0]!.toUpperCase()}${subject.slice(1)} was not ${done}.`;
  return `${what} ${messageOf(error)}`;
}
