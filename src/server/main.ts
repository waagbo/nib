import { readConfig } from "./config.js";
import { startServer } from "./server.js";

try {
  const server = await startServer(readConfig(process.env));
  console.log(`Taskboard is listening on port ${server.port}`);
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => void server.close());
  }
} catch (error) {
  console.error("Taskboard could not start:", error instanceof Error && error.message ? error.message : error);
  process.exitCode = 1;
}
