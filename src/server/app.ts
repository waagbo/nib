import { fileURLToPath } from "node:url";
import express, { type ErrorRequestHandler } from "express";
import type pg from "pg";
import { authRoutes } from "./auth.js";
import { boardRoutes } from "./boards.js";
import { cardRoutes } from "./cards.js";
import { ApiError } from "./errors.js";
import { listRoutes } from "./lists.js";

// The built browser app, next to the built server.
const clientDir = fileURLToPath(new URL("../client", import.meta.url));

export function createApp(pool: pg.Pool) {
  const app = express();

  const api = express.Router();
  api.use(express.json());
  api.use(authRoutes(pool));
  api.use(boardRoutes(pool));
  api.use(listRoutes(pool));
  api.use(cardRoutes(pool));
  api.use(() => {
    throw new ApiError(404, "Not found");
  });
  api.use(sendError);
  app.use("/api", api);

  app.use(express.static(clientDir, { index: false }));
  // Every other address is a screen of the app, which the browser code sorts out.
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/assets/")) return next();
    res.sendFile("index.html", { root: clientDir });
  });

  return app;
}

const sendError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof ApiError) {
    res.status(error.status).json({ error: error.message });
  } else if (error?.expose && error.status < 500) {
    // Raised by express.json, for example on a body that is not JSON.
    res.status(error.status).json({ error: "The request body could not be read" });
  } else {
    console.error(error);
    res.status(500).json({ error: "Something went wrong" });
  }
};
