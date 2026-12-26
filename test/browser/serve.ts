// Runs the built server, as `npm start` does, on a schema of its own.
import { createTestSchema } from '../database.ts';

process.env.DATABASE_URL = (await createTestSchema('test_browser')).url;
const built = '../../dist/server/index.js';
await import(built);
