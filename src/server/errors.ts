/** An error whose message and status are safe to send to the client. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export const badInput = (message: string) => new AppError(400, message);
export const notFound = () => new AppError(404, 'Not found');
export const unavailable = (cause?: unknown) =>
  new AppError(503, 'The database cannot be reached. Try again in a moment.', { cause });
