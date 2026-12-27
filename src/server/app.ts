import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import staticFiles from "@fastify/static";
import Fastify, { type FastifyError } from "fastify";
import pg from "pg";
import { createLoginPause } from "./accounts/pause.js";
import { accountRoutes } from "./accounts/routes.js";
import { renewSessionCookie } from "./accounts/sessions.js";
import { boardRoutes } from "./boards/boards.js";
import { cardRoutes } from "./boards/cards.js";
import { listRoutes } from "./boards/lists.js";
import { memberRoutes } from "./boards/members.js";
import { createDatabase } from "./db.js";
import { DatabaseUnavailable, HttpError } from "./errors.js";
import { migrate } from "./migrate.js";
import { describeInvalid } from "./schema.js";

export interface AppOptions {
  databaseUrl: string;
  /** How long the database may take to connect or to answer. */
  dbTimeoutMs?: number;
  /** How many wrong passwords within 15 minutes pause login for an email and address. */
  loginAttempts?: number;
  /** Take the visitor's address from the one proxy in front of the server. */
  trustProxy?: boolean;
  /** The clock of the login pause, in milliseconds. */
  now?: () => number;
  /** The built browser app. */
  webRoot?: string;
  log?: boolean;
}

const retryMs = 1000;

export async function createApp({
  databaseUrl,
  dbTimeoutMs = 5000,
  webRoot = fileURLToPath(new URL("../web/", import.meta.url)),
  log = false,
  loginAttempts = 10,
  trustProxy = false,
  // Not `Date.now`: setting the machine's clock must not end or stretch a pause.
  now = () => performance.now(),
}: AppOptions) {
  const app = Fastify({
    logger: log,
    forceCloseConnections: true,
    // Only who connects to the server is believed, so that a visitor cannot
    // choose their own address with a header.
    trustProxy: trustProxy && ((_address: string, hop: number) => hop === 0),
    ajv: { customOptions: { coerceTypes: false } },
    schemaErrorFormatter: describeInvalid,
  });
  const database = createDatabase(databaseUrl, dbTimeoutMs);

  // Prepare the tables now, or as soon as the database can be reached.
  let ready = false;
  let closed = false;
  let retry: NodeJS.Timeout | undefined;
  const prepare = async () => {
    try {
      await migrate(database);
      ready = true;
    } catch (error) {
      app.log.error(error, "Could not prepare the database");
      if (!closed) retry = setTimeout(() => void (preparing = prepare()), retryMs);
    }
  };
  let preparing = prepare();
  app.addHook("onClose", async () => {
    closed = true;
    clearTimeout(retry);
    await preparing;
    await database.close();
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        "default-src": ["'self'"],
        "base-uri": ["'none'"],
        "form-action": ["'self'"],
        "frame-ancestors": ["'none'"],
        "object-src": ["'none'"],
      },
    },
    // For the proxy that ends HTTPS to decide, not for this HTTP server.
    strictTransportSecurity: false,
  });
  await app.register(cookie);
  // Another site can send a text/plain form without asking. Accept JSON only.
  app.removeContentTypeParser("text/plain");
  app.decorateRequest("user");
  app.decorateRequest("heldSession");
  app.addHook("onSend", renewSessionCookie);

  app.addHook("onRequest", async (request, reply) => {
    if (!request.url.startsWith("/api/")) return;
    reply.header("cache-control", "no-store");
    if (!ready) throw new DatabaseUnavailable();
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    let status = error.statusCode ?? 500;
    let message = error.message;
    // Class 22 is bad data, such as a NUL character in a text.
    if (error instanceof pg.DatabaseError && error.code?.startsWith("22")) {
      status = 400;
      message = "The request has a value that cannot be stored";
    } else if (status >= 500 && !(error instanceof HttpError)) {
      status = 500;
      message = "Something went wrong on the server";
    }
    if (status >= 500) request.log.error(error);
    const maybeSaved = error instanceof DatabaseUnavailable && error.maybeSaved;
    return reply.code(status).send({ error: message, ...(maybeSaved && { maybeSaved }) });
  });

  accountRoutes(app, database, createLoginPause(loginAttempts, now));
  boardRoutes(app, database);
  listRoutes(app, database);
  cardRoutes(app, database);
  memberRoutes(app, database);

  const hasWeb = existsSync(webRoot);
  if (hasWeb) await app.register(staticFiles, { root: webRoot });
  app.setNotFoundHandler((request, reply) => {
    // The browser app has its own pages, such as /boards/1.
    if (hasWeb && request.method === "GET" && !request.url.startsWith("/api/")) {
      return reply.sendFile("index.html");
    }
    return reply.code(404).send({ error: "Not found" });
  });

  return app;
}
