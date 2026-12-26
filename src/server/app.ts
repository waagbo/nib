import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cookie from "@fastify/cookie";
import serveStatic from "@fastify/static";
import Fastify, { type FastifyError, type FastifyReply, type FastifyRequest } from "fastify";
import { migrate, openDatabase } from "./db.js";
import { HttpError, isDatabaseUnavailable } from "./errors.js";
import { accountRoutes } from "./routes/accounts.js";
import { boardRoutes } from "./routes/boards.js";
import { cardRoutes } from "./routes/cards.js";
import { listRoutes } from "./routes/lists.js";

export interface AppOptions {
  databaseUrl: string;
  loginMaxFailures?: number;
}

const CLIENT = fileURLToPath(new URL("../../dist/client/", import.meta.url));

const SECURITY_HEADERS = {
  "content-security-policy":
    "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
};

export async function buildApp({ databaseUrl, loginMaxFailures = 10 }: AppOptions) {
  const db = openDatabase(databaseUrl);
  try {
    await migrate(db);
  } catch (error) {
    await db.close();
    throw error;
  }

  const protect = (request: FastifyRequest, reply: FastifyReply) => {
    reply.headers(SECURITY_HEADERS);
    if (request.url.startsWith("/api")) reply.header("cache-control", "no-store");
    if (request.protocol === "https") reply.header("strict-transport-security", "max-age=31536000");
  };

  // trustProxy: behind a TLS proxy, X-Forwarded-Proto says the request came over HTTPS.
  const app = Fastify({
    trustProxy: true,
    bodyLimit: 256 * 1024,
    forceCloseConnections: true,
    // A broken address is answered before any hook runs.
    frameworkErrors(_error, request, reply) {
      protect(request, reply);
      void (reply as FastifyReply).code(400).send({ error: "The address is not valid" });
    },
  });
  app.addHook("onClose", () => db.close());
  await app.register(cookie);

  app.addHook("onRequest", async (request, reply) => protect(request, reply));

  // Only JSON bodies or none: a form on another site cannot send JSON.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_request, body, done) => {
    if (body === "") return done(null, undefined);
    try {
      done(null, JSON.parse(body as string));
    } catch {
      done(new HttpError(400, "The body is not valid JSON"));
    }
  });
  app.addContentTypeParser("*", { parseAs: "string" }, (_request, body, done) => {
    if (body === "") done(null, undefined);
    else done(new HttpError(400, "Only JSON bodies are accepted"));
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof HttpError) return reply.code(error.status).send({ error: error.message });
    if (isDatabaseUnavailable(error)) {
      console.error(`Database unavailable: ${error.message}`);
      return reply.code(503).send({ error: "The database is unavailable. Try again in a moment." });
    }
    if (error.statusCode && error.statusCode < 500) return reply.code(400).send({ error: error.message });
    console.error(`${request.method} ${request.url} failed:`, error);
    return reply.code(500).send({ error: "Something went wrong on the server" });
  });

  accountRoutes(app, db, loginMaxFailures);
  boardRoutes(app, db);
  listRoutes(app, db);
  cardRoutes(app, db);

  const hasClient = existsSync(CLIENT);
  if (hasClient) await app.register(serveStatic, { root: CLIENT });
  app.setNotFoundHandler((request, reply) => {
    const isPage = hasClient && request.method === "GET" && !/^\/(api|assets)(\/|\?|$)/.test(request.url);
    return isPage ? reply.sendFile("index.html") : reply.code(404).send({ error: "Not found" });
  });

  return app;
}
