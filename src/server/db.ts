import { readdir, readFile } from 'node:fs/promises';
import postgres from 'postgres';

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;

export function connect(url: string): Sql {
  return postgres(url, { onnotice: () => {} });
}

const migrations = new URL('./migrations/', import.meta.url);

/** Applies the numbered migration files that this database has not seen, in order. */
export async function migrate(sql: Sql): Promise<void> {
  const files = (await readdir(migrations)).filter((file) => file.endsWith('.sql')).sort();

  await sql.begin(async (tx) => {
    // Servers starting at the same time take turns.
    await tx`select pg_advisory_xact_lock(hashtext(current_schema() || ':migrate'))`;
    await tx`create table if not exists schema_migrations (name text primary key)`;
    const applied = new Set((await tx`select name from schema_migrations`).map((row) => row.name));

    for (const file of files) {
      if (applied.has(file)) continue;
      await tx.unsafe(await readFile(new URL(file, migrations), 'utf8'));
      await tx`insert into schema_migrations (name) values (${file})`;
    }
  });
}
