/** An error whose message and status are safe to send to the client. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
    options?: ErrorOptions,
    readonly headers: Record<string, string> = {},
  ) {
    super(message, options);
  }
}

export const tooMany = (message: string, retryAfterSeconds: number) =>
  new AppError(429, message, undefined, { 'retry-after': String(retryAfterSeconds) });
export const badInput = (message: string) => new AppError(400, message);
export const notFound = (message = 'Not found') => new AppError(404, message);
export const forbidden = (message: string) => new AppError(403, message);
export const conflict = (message: string) => new AppError(409, message);
export const unavailable = (cause?: unknown) =>
  new AppError(503, 'The database cannot be reached. Try again in a moment.', { cause });
