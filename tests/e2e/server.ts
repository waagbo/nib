// The built server, on an empty schema.
import { emptySchema } from '../schema.js';

process.env.DATABASE_URL = (await emptySchema('test_e2e')).url;
// Lets each test have an address of its own, so they do not use up each other's sign-ups.
process.env.TRUST_PROXY = '1';
await import(new URL('../../dist/server/server/index.js', import.meta.url).href);
