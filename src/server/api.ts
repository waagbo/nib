import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import type { User } from '../shared/api.js'
import { boardRoutes } from './boards.js'
import { cardRoutes } from './cards.js'
import { listRoutes } from './lists.js'
import { memberRoutes } from './members.js'
import { userRoutes } from './users.js'
import { HttpError } from './errors.js'
import type { Sessions } from './sessions.js'

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Answers without a login. Every other route under /api requires one. */
    public?: boolean
  }
  interface FastifyRequest {
    /** The logged-in User. Set on every route that is not public. */
    user?: User
  }
}

/** Everything under /api. */
export function apiRoutes(pool: pg.Pool, sessions: Sessions) {
  return async (api: FastifyInstance) => {
    api.addHook('onRequest', async (request) => {
      if (request.routeOptions.config.public) return
      request.user = await sessions.findUser(request)
      if (!request.user) throw new HttpError(401, 'you are not logged in')
    })
    // Declared here so that unknown API addresses pass through the hook above too.
    api.setNotFoundHandler(async () => {
      throw new HttpError(404, 'not found')
    })

    userRoutes(api, pool, sessions)
    boardRoutes(api, pool)
    memberRoutes(api, pool)
    listRoutes(api, pool)
    cardRoutes(api, pool)
  }
}
