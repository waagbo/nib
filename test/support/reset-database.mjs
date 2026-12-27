// Empties the database named in DATABASE_URL, creating it if needed.
import pg from "pg";
import { adminUrl } from "./database-url.mjs";
import { dropDatabase } from "./drop-database.mjs";

const target = new URL(process.env.DATABASE_URL);
const name = target.pathname.slice(1);

const client = new pg.Client({ connectionString: adminUrl });
await client.connect();
await dropDatabase(client, name);
await client.query(`CREATE DATABASE "${name}"`);
await client.end();
