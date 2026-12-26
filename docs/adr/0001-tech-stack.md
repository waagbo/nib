# Tech stack

Taskboard is TypeScript on Node.js 22 with PostgreSQL, run as one server that delivers both the JSON API and a React single-page app. One language covers server and browser, and PostgreSQL's transactions keep card order the same for everyone.

| Choice | Reason |
| --- | --- |
| Node.js 22 | Already installed. Node 26 (LTS) was considered. |
| Host-neutral: one Node process and any PostgreSQL | No platform-specific services to be tied to. |
| Fastify | Validates request bodies against JSON Schema out of the box. Express and Hono were considered. |
| React single-page app, no server rendering | Widest choice of libraries. Vue and Svelte were considered. |
| Plain SQL with Postgres.js, numbered migration files applied at startup | The data model is small and the reordering transactions stay explicit. ORMs and query builders (Drizzle, Prisma) were passed over. |
| Server-side sessions in PostgreSQL, session ID in a cookie | Logging out ends the session on the server, which a signed token alone does not. |
| `scrypt` password hashes, random salt per user | Built into Node, so no native dependency. Argon2 was considered. |
| `@hello-pangea/dnd` | Built for moving items within and between lists, with mouse, touch and keyboard. dnd-kit was considered. |
| Vite and CSS Modules | Tailwind and component libraries were passed over. |
| Vitest against a real PostgreSQL, Playwright for browser flows | Covers the API with its database, and interactions such as dragging a card. |

## Consequences

- Node.js 22 reaches [end of life](https://github.com/nodejs/Release/blob/main/schedule.json) on 2027-04-30 and gets no security fixes after that, so an upgrade is due before then.
- Row types are maintained by hand.
