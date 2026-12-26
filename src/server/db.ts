import pg from "pg";

// Keep DATE columns as "YYYY-MM-DD" strings instead of local-midnight Date objects.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function connect(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString });
  // An idle connection that drops must not take the server down.
  pool.on("error", (error) => console.error("Database connection lost:", error.message));
  return pool;
}

export async function transaction<T>(
  db: Db,
  work: (tx: Tx) => Promise<T>,
  begin = "BEGIN",
): Promise<T> {
  const tx = await db.connect();
  let broken = false;
  try {
    await tx.query(begin);
    const result = await work(tx);
    await tx.query("COMMIT");
    return result;
  } catch (error) {
    await tx.query("ROLLBACK").catch(() => {
      broken = true;
    });
    throw error;
  } finally {
    tx.release(broken);
  }
}
