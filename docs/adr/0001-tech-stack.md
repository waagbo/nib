# Tech stack

The repository had no code when we made these decisions. `docs/design.md` already set TypeScript, Node.js, PostgreSQL and one server process. This record gives each decision and its reason.

## Decisions

- **TypeScript** for the server and the browser code, because one language serves both.
- **PostgreSQL** as the only data store. Its transactions keep the order of lists and cards consistent.
- **Node.js 22**, because this version is installed. Its support ends on 2027-04-30 ([release schedule](https://github.com/nodejs/Release/blob/main/schedule.json)). We did not select Node.js 26, which has support until April 2029.
- **Fastify** as the server framework. It can validate each request body against a JSON Schema ([documentation](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/)). The API has many small bodies. We also considered Express and Hono.
- **React** with **Vite** for a single-page app, which the server delivers. React is widely known and has many libraries for drag and drop. We also considered Svelte, Vue and no framework.
- **Kysely** for database access. The queries stay close to SQL, and TypeScript checks them. We must write the table types and keep them correct. We also considered the `pg` driver alone, Drizzle and Prisma.
- **The Kysely migrator** prepares the tables when the server starts ([documentation](https://kysely.dev/docs/migrations)). A `CREATE TABLE IF NOT EXISTS` script cannot change a table that exists.
- **Sessions in PostgreSQL**, with a random session identifier in a cookie. Thus logout ends the session on the server. A signed token (JWT) stays valid until it expires, unless the server keeps a list of cancelled tokens.
- **`@dnd-kit/core`** with its sortable preset for drag and drop. It supports mouse, touch and keyboard input ([README](https://github.com/clauderic/dnd-kit)). On 2026-12-26, npm showed no change to this package since December 2024. We did not select `@dnd-kit/react`, which was at version 0.5.
- **Vitest** for API tests against a real PostgreSQL database, and **Playwright** for browser tests. A simulated database does not show errors in the queries or in the order of cards.
- **No hosting provider yet.** The app is one Node.js process that needs only `DATABASE_URL` and `PORT`.
- **One `package.json`** for the server and the browser code. The TypeScript compiler builds the server.
