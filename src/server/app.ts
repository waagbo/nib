import fastifyCookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { authRoutes } from "./auth.js";
import { boardRoutes } from "./boards.js";
import { cardRoutes } from "./cards.js";
import { openDatabase } from "./database.js";
import { errorResponses, HttpError } from "./errors.js";
import { listRoutes } from "./lists.js";

interface Options {
  databaseUrl: string;
  port: number;
  /** The built user interface. Without it, only the API is served. */
  webRoot?: string;
}

export async function startServer({ databaseUrl, port, webRoot }: Options) {
  const pool = await openDatabase(databaseUrl);
  // Behind a proxy that ends HTTPS, the forwarded protocol is what tells us to mark the cookie Secure.
  const app = Fastify({ trustProxy: true });
  app.addHook("onClose", () => pool.end());
  // JSON only: a page on another site can send plain text with a visitor's cookie, but not JSON.
  app.removeContentTypeParser("text/plain");
  errorResponses(app);
  app.setNotFoundHandler(() => {
    throw new HttpError(404, "Not found");
  });
  await app.register(fastifyCookie);
  authRoutes(app, pool);
  boardRoutes(app, pool);
  listRoutes(app, pool);
  cardRoutes(app, pool);
  if (webRoot) await app.register(fastifyStatic, { root: webRoot });
  await app.listen({ port, host: "0.0.0.0" });
  return app;
}
