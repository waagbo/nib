import type { AddressInfo } from "node:net";
import pg from "pg";
import { createApp } from "./app.js";
import { prepareTables } from "./db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: databaseUrl });
// An idle connection that drops must not take the server down with it.
pool.on("error", (error) => console.error(error));

await prepareTables(pool);

const server = createApp(pool).listen(Number(process.env.PORT || 3000), (error) => {
  if (error) throw error;
  console.log(`Taskboard is listening on port ${(server.address() as AddressInfo).port}`);
});
