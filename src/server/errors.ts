/** An answer other than success: the status, and what the user is told. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export class DatabaseUnavailable extends HttpError {
  constructor(cause?: unknown) {
    super(503, 'The database is not available. Try again in a moment.');
    this.cause = cause;
  }
}
