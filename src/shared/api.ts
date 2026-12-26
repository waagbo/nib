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
  /** In order. Cards cannot be added yet. */
  cards: never[]
}

export interface ApiError {
  error: string
}

/** Length limits, in characters. */
export const LIMITS = {
  name: 100,
  email: 254,
  passwordMin: 8,
  passwordMax: 1000,
} as const
