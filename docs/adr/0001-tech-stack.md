# Tech stack

Taskboard is a small app with a basic design (`docs/design.md`), so we chose a plain stack with few dependencies to be tied to.

| Area | Choice | Reason |
| --- | --- | --- |
| Language and runtime | TypeScript on Node.js 22 | One language for server and browser, so they can share the API's types. 22 is the installed version. |
| Data store | PostgreSQL 16, the only store | The data is relational, and moving cards needs transactions to keep a shared order correct. 16 is the installed version. |
| UI | React 19 single-page app, built with Vite 8 | Fits the JSON API and the client-side work that drag and drop needs. |
| Server | Fastify 5 | Built-in request validation with JSON Schema. |
| Database access | Kysely and its migrator, run when the server starts | Type-safe queries with the SQL still visible, and the server prepares its own tables. |
| Login | Our own email and password. The cookie holds a random session ID, and sessions are stored in PostgreSQL | Logout really ends the session. |
| Hosting | No provider chosen, and no dependence on any one | The app needs only Node.js and PostgreSQL, configured by `DATABASE_URL` and `PORT`. |
| Drag and drop | dnd-kit (`@dnd-kit/react`), version pinned, used only inside the board screen | Documents touch and keyboard input and sorting across lists. |
| Styling | CSS Modules, no component library | Four screens do not justify another dependency. |

## Considered Options

- Svelte or Vue instead of React.
- Express or Hono instead of Fastify.
- A full ORM such as Prisma, or hand-written SQL, instead of Kysely.
- Signed tokens (JWT), which are harder to revoke, or an outside login provider, which the sign-up form in the design does not call for.
- Pragmatic drag and drop instead of dnd-kit. Its documentation could not be read when this was decided.
- Tailwind instead of CSS Modules.

## Consequences

- Node.js 22 reaches end of life on 30 April 2027 and gets no security fixes after that ([release schedule](https://raw.githubusercontent.com/nodejs/Release/main/schedule.json)). PostgreSQL 16 is supported until November 2028 ([versioning policy](https://www.postgresql.org/support/versioning/)).
- `@dnd-kit/react` is still 0.x, so its API may change between releases ([changelog](https://dndkit.com/changelog)). Its React 19 support was not confirmed, so the first drag-and-drop slice checks it.
