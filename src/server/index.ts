import { fileURLToPath } from "node:url";
import { buildApp } from "./app.js";

const app = await buildApp({
  databaseUrl: process.env.DATABASE_URL,
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  clientDir: fileURLToPath(new URL("../client/", import.meta.url)),
  logger: { level: "warn" },
});

await app.listen({ port: Number(process.env.PORT ?? 3000), host: "0.0.0.0" });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close());
}
