import { fileURLToPath } from "node:url";
import { startServer } from "./app.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("Set DATABASE_URL to the PostgreSQL database to use");
  process.exit(1);
}

const app = await startServer({
  databaseUrl,
  port: Number(process.env.PORT || 3000),
  webRoot: fileURLToPath(new URL("../web", import.meta.url)),
});
console.log(`Taskboard is running on port ${(app.server.address() as { port: number }).port}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close());
}
