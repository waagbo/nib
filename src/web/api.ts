export class ApiError extends Error {
  constructor(
    /** 0 when the server could not be reached. */
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, 'could not reach the server');
  }

  const answer = await response.json().catch(() => undefined);
  if (!response.ok) throw new ApiError(response.status, answer?.error ?? 'something went wrong');
  return answer as T;
}

export const api = {
  get: <T,>(url: string) => request<T>('GET', url),
  post: <T,>(url: string, body?: unknown) => request<T>('POST', url, body),
  patch: <T,>(url: string, body: unknown) => request<T>('PATCH', url, body),
  delete: (url: string) => request<void>('DELETE', url),
};

export const messageOf = (failure: unknown) => (failure instanceof ApiError ? failure.message : 'something went wrong');

/** A failed request either means signing in again, or has something to show. */
export function report(failure: unknown, onSignedOut: () => void, show: (message: string) => void) {
  if (failure instanceof ApiError && failure.status === 401) onSignedOut();
  else show(messageOf(failure));
}
