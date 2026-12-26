import { existsSync } from 'node:fs'
import fastifyStatic from '@fastify/static'
import type { FastifyInstance } from 'fastify'
import { HttpError } from './errors.js'

/** The built browser app, served for every address that is not under /api. */
export function userInterface(root: string) {
  return async (app: FastifyInstance) => {
    // The API tests run the server without a build.
    const built = existsSync(`${root}/index.html`)
    if (built) await app.register(fastifyStatic, { root, wildcard: false })

    app.setNotFoundHandler(async (request, reply) => {
      const isScreen = request.method === 'GET' && !request.url.startsWith('/assets/')
      if (!built || !isScreen) throw new HttpError(404, 'not found')
      return reply.sendFile('index.html')
    })
  }
}
