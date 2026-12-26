# Tech stack

The [design](../design.md) fixes TypeScript, PostgreSQL as the only data store, and one Node.js server that serves both API and UI, run with `npm install`, `npm run build` and `npm start`. We chose the rest to keep a small app simple, as follows.

| Area | Choice | Reason |
| --- | --- | --- |
| Runtime | Node.js 22 | It is what is installed. Its support ends on 30 April 2027 ([schedule](https://github.com/nodejs/Release/blob/main/schedule.json)); Node 24 and 26 were the longer-supported options. |
| Database | PostgreSQL 16 | Installed, and supported until November 2028 ([policy](https://www.postgresql.org/support/versioning/)). |
| Project layout | One npm package, strict TypeScript, server and browser code together | Matches the single server and the three npm commands. |
| User interface | React with Vite | Builds to files the Node.js server can serve. |
| Drag and drop | `@dnd-kit/react` | Handles mouse and touch ([docs](https://dndkit.com/extend/sensors/pointer-sensor.md)), which the phone requirement needs. It is before version 1.0, so upgrades may break things. |
| Server | Fastify | Built-in request validation and good TypeScript support. Express and Hono were the alternatives. |
| Database access | Plain SQL with `pg`; numbered `.sql` migrations applied at startup | The data model is small and reordering is clearer in SQL. Row types are kept in step by hand; Drizzle was the alternative. |
| Login | Random session token in an `HttpOnly` cookie, sessions stored in PostgreSQL | Logging out really ends the session. |
| Passwords | `scrypt` from Node.js | No extra dependency. There is no password reset, so a forgotten password locks the account. |
| Tests | Vitest, API tests against a real PostgreSQL; Playwright for browser flows | Ordering and access rules depend on the real database, and drag and drop on a real browser. |
| CI | None for now | There is no remote. Tests run locally with `npm test`. |
| Hosting | Not decided | The server stays a plain Node.js process configured by `DATABASE_URL` and `PORT`, with nothing tied to a host. |
