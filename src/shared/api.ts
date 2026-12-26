/** The shapes the API sends, shared by the server and the browser. */

export interface User {
  id: number
  name: string
  email: string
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
