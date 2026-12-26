import { fileURLToPath } from 'node:url'
import cookie from '@fastify/cookie'
import Fastify from 'fastify'
import { apiRoutes } from './api.js'
import { openDatabase } from './database.js'
import { sendError } from './errors.js'
import { userInterface } from './userInterface.js'
import { createSessions, THIRTY_DAYS_IN_SECONDS } from './sessions.js'

export interface ServerOptions {
  databaseUrl: string
  /** 0 picks a free port. */
  port: number
  sessionSeconds?: number
}

// Where `npm run build` puts the browser code, next to the built server.
const webRoot = fileURLToPath(new URL('../web/', import.meta.url))

export async function startServer({ databaseUrl, port, sessionSeconds = THIRTY_DAYS_IN_SECONDS }: ServerOptions) {
  const pool = await openDatabase(databaseUrl)
  // trustProxy lets a TLS-terminating proxy tell us the visitor came over HTTPS.
  const app = Fastify({
    trustProxy: true,
    logger: { level: 'error' },
    // Errors Fastify finds before routing, such as a badly encoded address.
    frameworkErrors: sendError,
  })
  app.addHook('onClose', () => pool.end())
  app.setErrorHandler(sendError)
  // JSON only: a form on another site can send plain text without asking first.
  app.removeContentTypeParser('text/plain')

  await app.register(cookie)
  await app.register(apiRoutes(pool, createSessions(pool, sessionSeconds)), { prefix: '/api' })
  await app.register(userInterface(webRoot))

  const address = await app.listen({ port, host: '0.0.0.0' })
  return { url: address.replace('0.0.0.0', '127.0.0.1'), close: () => app.close() }
}
