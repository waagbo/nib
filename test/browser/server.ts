// Starts the built app on an empty test database.
import resetTestDatabase, { testDatabaseUrl } from '../database.ts';

await resetTestDatabase();
process.env.DATABASE_URL = testDatabaseUrl();
await import('../../dist/server/main.js' as string);
