import type { ErrorBody } from '../shared/api';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: object): Promise<T> {
  const response = await fetch(path, {
    method,
    ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as ErrorBody | null;
    throw new ApiError(response.status, error?.error ?? 'something went wrong');
  }
  // 204 has no body.
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
