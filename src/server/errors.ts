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
  constructor(cause?: unknown) {
    super(503, "The database is not available. Try again shortly.");
    this.cause = cause;
  }
}
