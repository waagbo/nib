export type User = { id: number; name: string; email: string }
export type BoardSummary = { id: number; name: string; ownerId: number }
export type Card = {
  id: number
  listId: number
  title: string
  description: string
  dueDate: string | null
  assigneeId: number | null
  position: number
}
export type List = { id: number; name: string; position: number; cards: Card[] }
export type Board = BoardSummary & { members: User[]; lists: List[] }

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

let onExpired = () => {}
/** Called when a request is refused because the login has run out. */
export const whenLoginExpires = (listener: () => void) => {
  onExpired = listener
}

export async function api<T = void>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, body?: object) {
  let response: Response
  try {
    response = await fetch(url, {
      method,
      headers: body && { 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'Could not reach the server')
  }
  const answer = response.status === 204 ? undefined : await response.json().catch(() => undefined)
  // For these, 401 means something else than a login that ran out.
  if (response.status === 401 && url !== '/api/login' && url !== '/api/me') onExpired()
  if (!response.ok) throw new ApiError(response.status, answer?.error ?? 'Something went wrong')
  return answer as T
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong')
