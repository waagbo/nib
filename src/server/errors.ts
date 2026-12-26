import type { ErrorRequestHandler } from 'express';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const notFound = () => new HttpError(404, 'Not found');

export const errorHandler: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) return next(error);
  if (error instanceof HttpError) return void response.status(error.status).json({ error: error.message });
  // What the JSON body parser throws.
  if (error?.type === 'entity.too.large') return void response.status(413).json({ error: 'That is too much to send' });
  if (typeof error?.type === 'string' && error.status < 500) {
    return void response.status(error.status).json({ error: 'The request could not be read' });
  }
  console.error(error);
  response.status(500).json({ error: 'Something went wrong' });
};
