/** An error whose status code and message go to the client. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

export class DatabaseUnavailable extends HttpError {
  constructor(
    cause?: unknown,
    /** The database did not say whether it saved the change. */
    readonly maybeSaved = false,
  ) {
    super(503, maybeSaved ? "The database did not confirm the change." : "The database is not available. Try again shortly.");
    this.cause = cause;
  }
}
