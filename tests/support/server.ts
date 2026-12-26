import { startServer, type ServerOptions } from '../../src/server/server.js'
import { createClient } from './client.js'
import { createTestDatabase } from './database.js'

/** The app on a free port, against its own empty database. */
export async function startTestServer(options: Partial<ServerOptions> = {}) {
  const database = await createTestDatabase()
  const server = await startServer({ databaseUrl: database.url, port: 0, ...options })

  return {
    url: server.url,
    databaseUrl: database.url,
    client: () => createClient(server.url),
    async stop() {
      await server.close()
      await database.drop()
    },
  }
}
