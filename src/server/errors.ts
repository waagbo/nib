export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

/** For what does not exist, and for what the person has no access to. */
export const notFound = () => new HttpError(404, "Not found");
