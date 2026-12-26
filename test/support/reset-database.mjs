// Empties the database named in DATABASE_URL, creating it if needed.
import pg from "pg";
import { adminUrl } from "./database-url.mjs";

const target = new URL(process.env.DATABASE_URL);
const name = target.pathname.slice(1);

const client = new pg.Client({ connectionString: adminUrl });
await client.connect();
await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
await client.query(`CREATE DATABASE "${name}"`);
await client.end();
