import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyServerOptions } from "fastify";
import pg from "pg";
import { authRoutes } from "./auth.js";
import { boardRoutes } from "./boards.js";
import { cardRoutes } from "./cards.js";
import { migrate } from "./db.js";
import { listRoutes } from "./lists.js";

export interface AppOptions {
  databaseUrl: string | undefined;
  /** Sign-ups allowed from one address in an hour. */
  signupLimit?: number;
  /** How many proxies in front of the server report the visitor's address. 0 when visitors connect directly. */
  trustProxy?: number;
  /** The built user interface, when this server delivers it. */
  clientDir?: string;
  logger?: FastifyServerOptions["logger"];
}

export async function buildApp(options: AppOptions) {
  const pool = new pg.Pool({ connectionString: options.databaseUrl });
  // A dropped idle connection is replaced at the next query. Unheard, its error would end the process.
  pool.on("error", (error) => console.error("Lost a database connection:", error.message));
  await migrate(pool);

  const hops = options.trustProxy ?? 0;
  // Safe only when the server cannot be reached except through those proxies.
  const app = Fastify({
    logger: options.logger ?? false,
    trustProxy: hops > 0 && ((_address: string, hop: number) => hop < hops),
  });
  app.addHook("onClose", () => pool.end());
  await app.register(cookie);
  // JSON bodies only: a form on another site cannot send one.
  app.removeContentTypeParser("text/plain");

  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) request.log.error(error);
    reply.code(status).send({ error: status >= 500 ? "Something went wrong" : error.message });
  });

  if (options.clientDir) await app.register(fastifyStatic, { root: options.clientDir, wildcard: false });
  app.setNotFoundHandler((request, reply) => {
    // Every other address is a screen of the single-page app.
    if (options.clientDir && request.method === "GET" && !request.url.startsWith("/api/")) {
      return reply.sendFile("index.html");
    }
    return reply.code(404).send({ error: "Not found" });
  });

  await authRoutes(app, pool, options.signupLimit ?? 20);
  boardRoutes(app, pool);
  listRoutes(app, pool);
  cardRoutes(app, pool);
  return app;
}
