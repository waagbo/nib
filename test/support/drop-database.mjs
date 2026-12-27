/**
 * Drops a database that may still have connections. Not `WITH (FORCE)`: that needs the right to
 * end every process in the database, and an autovacuum worker there is out of this role's reach.
 * Without it, PostgreSQL stops autovacuum itself and waits for the connections ended here.
 */
export async function dropDatabase(client, name) {
  await client.query(
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND usename = current_user",
    [name],
  );
  await client.query(`DROP DATABASE IF EXISTS "${name}"`);
}
