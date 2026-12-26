// Runs the built server, as `npm start` does, on a schema of its own. It is run as behind a
// proxy, so that the tests can sign up from more addresses than one (see `ownAddress`).
import { createTestSchema } from '../database.ts';

process.env.DATABASE_URL = (await createTestSchema('test_browser')).url;
process.env.TRUST_PROXY = 'true';
const built = '../../dist/server/index.js';
await import(built);
