const TIMEOUT = 15_000;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let onSessionEnd = () => {};
export function whenSessionEnds(listener: () => void) {
  onSessionEnd = listener;
}

export async function api<T = void>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    text = await response.text();
  } catch (error) {
    const timedOut = (error as Error).name === 'TimeoutError';
    throw new ApiError(0, timedOut ? 'The server did not answer in time' : 'Could not reach the server');
  }
  let json: any;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    throw new ApiError(response.status, 'The server gave an answer that makes no sense');
  }
  if (response.ok) return json as T;
  // Logging in answers 401 for a wrong password, which ends no session.
  if (response.status === 401 && path !== '/login') onSessionEnd();
  throw new ApiError(response.status, json?.error ?? 'Something went wrong');
}
