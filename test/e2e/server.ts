// Runs the built app on an empty database, and drops it when told to stop.
import { spawn } from "node:child_process";
import { temporaryDatabase } from "../database.js";

const database = await temporaryDatabase();
const app = spawn(process.execPath, ["dist/server/server/main.js"], {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: database.url },
});
app.on("exit", async (code) => {
  await database.drop();
  process.exit(code ?? 0);
});
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => app.kill(signal));
