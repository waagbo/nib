import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

// A due date is a day, not a moment: keep it as `2027-03-01`.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

const migrationsDir = new URL("../../migrations/", import.meta.url);

export type Db = pg.Pool | pg.PoolClient;

/** Runs `work` in one transaction. */
export async function transaction<T>(pool: pg.Pool, work: (tx: pg.PoolClient) => Promise<T>): Promise<T> {
  const tx = await pool.connect();
  // The pool does not listen while a client is out. Unheard, a dropped connection would end the process.
  let lost: Error | undefined;
  const onError = (error: Error) => void (lost = error);
  tx.on("error", onError);
  try {
    await tx.query("begin");
    const result = await work(tx);
    await tx.query("commit");
    return result;
  } catch (error) {
    // On a lost connection this fails too, and the first error is the one that tells why.
    await tx.query("rollback").catch(onError);
    throw error;
  } finally {
    tx.off("error", onError);
    tx.release(lost);
  }
}

/** Applies the numbered SQL files that this database has not had yet. */
export async function migrate(pool: pg.Pool): Promise<void> {
  const files = (await readdir(migrationsDir)).filter((file) => file.endsWith(".sql")).sort();
  await transaction(pool, async (tx) => {
    // Two servers may start at the same time.
    await tx.query("select pg_advisory_xact_lock(727001)");
    await tx.query("create table if not exists migrations (name text primary key)");
    const applied = new Set((await tx.query("select name from migrations")).rows.map((row) => row.name));
    for (const file of files.filter((name) => !applied.has(name))) {
      await tx.query(await readFile(new URL(file, migrationsDir), "utf8"));
      await tx.query("insert into migrations (name) values ($1)", [file]);
    }
  });
}
