import { createApp } from "./app.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("Set DATABASE_URL, for example postgres://user:password@localhost:5432/taskboard");
  process.exit(1);
}

const app = await createApp({ databaseUrl, log: true });
await app.listen({ port: Number(process.env.PORT || 3000), host: "0.0.0.0" });

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}
