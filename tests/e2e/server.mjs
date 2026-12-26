import { createSchema } from "../support/database.mjs";

const schema = await createSchema("e2e");
process.env.DATABASE_URL = schema.url;
process.env.PORT = process.env.E2E_PORT;
delete process.env.LOGIN_MAX_FAILURES;
await import("../../dist/server/index.js");
