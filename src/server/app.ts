import { join } from "node:path";
import express, { type ErrorRequestHandler, type Express, type RequestHandler } from "express";
import { authRoutes, requireUser } from "./auth.js";
import type { Db } from "./db.js";
import { HttpError } from "./errors.js";
import { boardRoutes } from "./routes/boards.js";
import { cardRoutes } from "./routes/cards.js";
import { listRoutes } from "./routes/lists.js";

const securityHeaders: RequestHandler = (_req, res, next) => {
  res.set({
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
  });
  next();
};

/** Refuses changes that another site makes a browser send, with its cookie. */
const sameOriginOnly: RequestHandler = (req, _res, next) => {
  const site = req.headers["sec-fetch-site"];
  const reading = req.method === "GET" || req.method === "HEAD";
  if (!reading && (site === "cross-site" || site === "same-site")) {
    throw new HttpError(403, "Requests from other sites are not allowed");
  }
  next();
};

const errors: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
  } else if (error?.type === "entity.parse.failed") {
    res.status(400).json({ error: "The body is not valid JSON" });
  } else if (typeof error?.status === "number" && error.status < 500) {
    res.status(error.status).json({ error: error.message });
  } else {
    console.error(error);
    res.status(500).json({ error: "Something went wrong" });
  }
};

/** The API, and the built user interface from `webDir` when it is given. */
export function createApp(db: Db, webDir?: string): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(securityHeaders);

  const api = express.Router();
  api.use(sameOriginOnly, express.json({ limit: "100kb" }));
  api.use(authRoutes(db));
  const signedIn = requireUser(db);
  api.use("/boards", signedIn, boardRoutes(db));
  api.use("/cards", signedIn, cardRoutes(db));
  // POST /boards/:id/lists has already passed the check on /boards above.
  api.use("/lists", signedIn);
  api.use(listRoutes(db));
  api.use(() => {
    throw new HttpError(404, "Not found");
  });
  app.use("/api", api);

  if (webDir) {
    app.use(express.static(webDir));
    // Every other page is drawn by the browser code.
    app.get("/{*path}", (_req, res) => {
      res.sendFile(join(webDir, "index.html"));
    });
  }

  app.use(errors);
  return app;
}
