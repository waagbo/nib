import cookie from '@fastify/cookie'
import Fastify from 'fastify'
import { authRoutes, requireLogin } from './auth.js'
import { boardRoutes } from './boards.js'
import { cardRoutes } from './cards.js'
import { connect, migrate } from './db.js'
import { listRoutes } from './lists.js'
import { webRoutes } from './web.js'

export type AppOptions = {
  databaseUrl: string
}

export async function buildApp({ databaseUrl }: AppOptions) {
  const pool = connect(databaseUrl)
  await migrate(pool)

  // The host's proxy says who is calling and whether it was over HTTPS. It is believed only when it
  // connects from a private address, so a client on the internet cannot claim another address.
  const app = Fastify({ trustProxy: 'loopback, linklocal, uniquelocal' })
  // JSON only: a form on another site cannot send it.
  app.removeContentTypeParser('text/plain')
  app.addHook('onClose', () => pool.end())
  await app.register(cookie)
  app.setErrorHandler((error: Error & { statusCode?: number }, _request, reply) => {
    const status = error.statusCode ?? 500
    if (status >= 500) console.error(error)
    reply.status(status).send({ error: status >= 500 ? 'Something went wrong' : error.message })
  })
  await webRoutes(app)
  authRoutes(app, pool)
  // Everything registered here needs a login, checked before the body is even read.
  await app.register(async (loggedIn) => {
    loggedIn.addHook('onRequest', requireLogin(pool))
    boardRoutes(loggedIn, pool)
    listRoutes(loggedIn, pool)
    cardRoutes(loggedIn, pool)
  })
  return app
}
