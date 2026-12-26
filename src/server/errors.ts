import type { FastifyInstance } from "fastify";

/** Ends a request with this status and the body `{ error: message }`. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

export function errorResponses(app: FastifyInstance) {
  app.setErrorHandler((error: Error & { statusCode?: number }, _request, reply) => {
    // A body that is not JSON is invalid input like any other.
    const status = error.statusCode === 415 ? 400 : (error.statusCode ?? 500);
    if (status < 500) return reply.code(status).send({ error: error.message });
    console.error(error);
    return reply.code(status).send({ error: "Something went wrong on the server" });
  });
}
