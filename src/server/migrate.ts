import { readdir, readFile } from "node:fs/promises";
import type pg from "pg";

// Resolves to the repository's migrations/ from both src/server and dist/server.
const directory = new URL("../../migrations/", import.meta.url);

/** Applies, in number order, every migration this database hasn't had yet. */
export async function migrate(pool: pg.Pool) {
  const files = (await readdir(directory)).filter((file) => /^\d+_.+\.sql$/.test(file));
  files.sort((a, b) => parseInt(a, 10) - parseInt(b, 10));

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Servers starting at the same time take turns; the lock ends with the transaction.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('taskboard:migrate'))");
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY, name text NOT NULL)",
    );
    const applied = await client.query<{ version: number }>("SELECT version FROM schema_migrations");
    const done = new Set(applied.rows.map((row) => row.version));
    for (const file of files) {
      const version = parseInt(file, 10);
      if (done.has(version)) continue;
      await client.query(await readFile(new URL(file, directory), "utf8"));
      await client.query("INSERT INTO schema_migrations (version, name) VALUES ($1, $2)", [version, file]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
