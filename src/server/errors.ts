export class HttpError extends Error {
  readonly statusCode: number
  constructor(statusCode: number, message: string) {
    super(message)
    this.statusCode = statusCode
  }
}

/** Also the answer for something that exists but that this person has no access to. */
export const notFound = () => new HttpError(404, 'Not found')
