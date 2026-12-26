import type { ApiError } from '../shared/api'

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

let onLoginEnded = () => {}

/** Called when any request finds that the login no longer works. */
export function whenLoginEnds(listener: () => void) {
  onLoginEnded = listener
}

export const isNotLoggedIn = (error: unknown) => error instanceof RequestError && error.status === 401

export const isNotFound = (error: unknown) => error instanceof RequestError && error.status === 404

export const isConflict = (error: unknown) => error instanceof RequestError && error.status === 409

/** A message fit to show on screen. */
export function messageFor(error: unknown) {
  if (!(error instanceof RequestError)) return 'Could not reach the server. Please try again.'
  return error.message.charAt(0).toUpperCase() + error.message.slice(1)
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (response.ok) return (response.status === 204 ? undefined : await response.json()) as T

  const { error } = (await response.json().catch(() => ({ error: 'something went wrong' }))) as ApiError
  // At /login a 401 means a wrong password, not an ended login.
  if (response.status === 401 && path !== '/login') onLoginEnded()
  throw new RequestError(response.status, error)
}
