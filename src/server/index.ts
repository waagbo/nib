import { fileURLToPath } from "node:url";
import express from "express";
import { api } from "./api.js";
import { createPool, migrate } from "./db.js";

const { DATABASE_URL, PORT } = process.env;
if (!DATABASE_URL) {
  console.error("DATABASE_URL is not set, for example: postgres://user:password@localhost:5432/taskboard");
  process.exit(1);
}

const db = createPool(DATABASE_URL);
await migrate(db);

const app = express();
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.set({
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
  });
  next();
});
app.use("/api", api(db));

// The built browser code: dist/web, seen from dist/server/server.
const web = fileURLToPath(new URL("../../web", import.meta.url));
app.use(express.static(web));
// Every other address is a screen of the app, which the browser code picks.
app.get("/{*path}", (_req, res) => {
  res.sendFile("index.html", { root: web });
});

const server = app.listen(Number(PORT || 3000), (err) => {
  if (err) throw err;
  const address = server.address();
  console.log(`Taskboard is on http://localhost:${typeof address === "object" ? address?.port : PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(() => void db.end());
    server.closeIdleConnections();
  });
}
