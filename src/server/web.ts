import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import fastifyStatic from '@fastify/static'
import type { FastifyInstance } from 'fastify'

const root = fileURLToPath(new URL('../../dist/web', import.meta.url))

/** The built user interface. Every address outside the API is a page of the single-page app. */
export async function webRoutes(app: FastifyInstance) {
  const built = existsSync(root)
  if (built) await app.register(fastifyStatic, { root })
  app.setNotFoundHandler((request, reply) => {
    const path = request.url.split('?')[0]
    if (built && request.method === 'GET' && !path.startsWith('/api/') && !path.startsWith('/assets/')) {
      return reply.sendFile('index.html')
    }
    return reply.status(404).send({ error: 'Not found' })
  })
}
