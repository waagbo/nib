/** A request that did not succeed. `status` is 0 when no answer came. */
export class RequestFailed extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Longer than the server allows itself, so its own error arrives first. */
const TIMEOUT_MS = 10_000;

export async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(path, {
      method,
      signal: abort.signal,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await response.json().catch(() => undefined);
    if (abort.signal.aborted) throw new Error('timed out');
    if (response.ok && json !== undefined) return json as T;
    throw new RequestFailed(response.status, json?.error ?? 'The server gave an answer that could not be read.');
  } catch (error) {
    if (error instanceof RequestFailed) throw error;
    throw new RequestFailed(
      0,
      abort.signal.aborted ? 'The server did not answer in time.' : 'Could not reach the server.',
    );
  } finally {
    clearTimeout(timer);
  }
}
