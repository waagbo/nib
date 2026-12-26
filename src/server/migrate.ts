import { readdir, readFile } from "node:fs/promises";
import type { Database } from "./db.js";

const directory = new URL("./migrations/", import.meta.url);

/** Applies the numbered SQL files that the database does not have yet. */
export async function migrate(database: Database): Promise<void> {
  const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
  await database.transaction(async (db) => {
    // Two servers that start together take turns.
    await db.query("SELECT pg_advisory_xact_lock(hashtext('taskboard:migrate'))");
    await db.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)");
    const applied = await db.query<{ name: string }>("SELECT name FROM schema_migrations");
    const names = new Set(applied.rows.map((row) => row.name));
    for (const file of files.filter((file) => !names.has(file))) {
      await db.query(await readFile(new URL(file, directory), "utf8"));
      await db.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
    }
  });
}
