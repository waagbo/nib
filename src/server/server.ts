import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyError } from "fastify";
import pg from "pg";
import { authRoutes } from "./auth.js";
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

  // trustProxy makes request.protocol follow X-Forwarded-Proto, which decides the Secure cookie flag.
  const app = Fastify({ trustProxy: true, forceCloseConnections: true });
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
    authRoutes(app, pool, sessions(pool, now));
    // The built user interface. Absent when only the API has been built, as in tests.
    if (existsSync(webRoot)) await app.register(fastifyStatic, { root: webRoot });
    await app.listen({ port, host: "0.0.0.0" });
  } catch (error) {
    await app.close();
    await pool.end();
    throw error;
  }

  const address = app.server.address();
  const listeningPort = typeof address === "object" && address ? address.port : port;
  return {
    port: listeningPort,
    url: `http://127.0.0.1:${listeningPort}`,
    async close() {
      await app.close();
      await pool.end();
    },
  };
}
