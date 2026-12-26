// Empties the database named in DATABASE_URL, creating it if needed.
import pg from "pg";

const target = new URL(process.env.DATABASE_URL);
const name = target.pathname.slice(1);
const admin = new URL(process.env.TEST_DATABASE_URL ?? "postgres://taskboard:taskboard@127.0.0.1:5432/taskboard");

const client = new pg.Client({ connectionString: admin.toString() });
await client.connect();
await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
await client.query(`CREATE DATABASE "${name}"`);
await client.end();
