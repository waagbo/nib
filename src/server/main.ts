import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { connect } from "./db.js";
import { prepareTables } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("Set DATABASE_URL to a PostgreSQL connection string.");
  process.exit(1);
}
const port = Number(process.env.PORT || 3000);

const db = connect(databaseUrl);
await prepareTables(db);

// This file runs from dist/server/server, and the built browser code is in dist/web.
const webDir = fileURLToPath(new URL("../../web", import.meta.url));
const server = createApp(db, webDir).listen(port, (error) => {
  if (error) throw error;
  console.log(`Taskboard is on http://localhost:${port}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(() => void db.end().then(() => process.exit(0)));
    server.closeIdleConnections();
  });
}
