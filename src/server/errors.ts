import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify'

/** Thrown to answer a request with a status code and `{ "error": message }`. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message)
  }
}

export function sendError(error: FastifyError | HttpError, request: FastifyRequest, reply: FastifyReply) {
  const status = error.statusCode ?? 500
  if (status >= 500) {
    request.log.error(error)
    return reply.code(500).send({ error: 'something went wrong' })
  }
  return reply.code(status).send({ error: error.message })
}
