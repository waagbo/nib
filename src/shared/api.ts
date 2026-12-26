/** The shapes the API sends, shared by the server and the browser. */

export interface User {
  id: number
  name: string
  email: string
}

export interface Board {
  id: number
  name: string
  ownerId: number
}

/** A Board with everything on it. */
export interface BoardContents extends Board {
  members: User[]
  /** In order. */
  lists: ListContents[]
}

export interface List {
  id: number
  name: string
  position: number
}

/** A List as it comes on a Board, with its Cards. */
export interface ListContents extends List {
  /** In order. */
  cards: Card[]
}

export interface Card {
  id: number
  listId: number
  title: string
  description: string
  /** A calendar date such as `2027-03-01`, with no time or time zone. */
  dueDate: string | null
  /** A Member of the Board. Cards cannot be given to anyone yet. */
  assigneeId: number | null
  position: number
}

export interface ApiError {
  error: string
}

/** Length limits, in characters. */
export const LIMITS = {
  name: 100,
  title: 200,
  description: 10_000,
  email: 254,
  passwordMin: 8,
  passwordMax: 1000,
} as const
