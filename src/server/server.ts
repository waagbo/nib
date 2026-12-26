import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyError, type FastifyReply } from "fastify";
import pg from "pg";
import { authRoutes } from "./auth.js";
import { boardRoutes } from "./boards.js";
import { cardRoutes } from "./cards.js";
import { listRoutes } from "./lists.js";
import { migrate } from "./migrate.js";
import { sessions } from "./sessions.js";

const webRoot = fileURLToPath(new URL("../../dist/web/", import.meta.url));

export interface ServerOptions {
  databaseUrl: string;
  port: number;
  /** The clock sessions expire by. Tests move it forward. */
  now?: () => Date;
}

/** Prepares the tables, then serves until closed. */
export async function startServer({ databaseUrl, port, now = () => new Date() }: ServerOptions) {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  // An idle connection dropping must not take the server down; the pool replaces it.
  pool.on("error", (error) => console.error("Database connection lost:", error.message));

  const app = Fastify({
    forceCloseConnections: true,
    // Requests Fastify rejects before routing skip the error handler below.
    frameworkErrors: (error, _request, reply: FastifyReply) =>
      reply.code(error.statusCode ?? 400).send({ error: error.message }),
  });
  const close = async () => {
    await app.close();
    await pool.end();
  };
  try {
    await migrate(pool);
    await app.register(cookie);
    app.setErrorHandler((error: FastifyError, _request, reply) => {
      const status = error.statusCode ?? 500;
      if (status < 500) return reply.code(status).send({ error: error.message });
      console.error(error);
      return reply.code(500).send({ error: "Something went wrong on the server" });
    });
    app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: "Not found" }));
    const sessionStore = sessions(pool, now);
    authRoutes(app, pool, sessionStore);
    boardRoutes(app, pool, sessionStore);
    listRoutes(app, pool, sessionStore);
    cardRoutes(app, pool, sessionStore);
    // The built user interface. Absent when only the API has been built, as in tests.
    if (existsSync(webRoot)) await app.register(fastifyStatic, { root: webRoot });
    await app.listen({ port, host: "0.0.0.0" });
  } catch (error) {
    await close();
    throw error;
  }

  const address = app.server.address();
  const listeningPort = typeof address === "object" && address ? address.port : port;
  return {
    port: listeningPort,
    url: `http://127.0.0.1:${listeningPort}`,
    close,
  };
}
