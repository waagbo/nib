# Tech stack

The design ([docs/design.md](../design.md)) fixes TypeScript for server and browser, PostgreSQL as the only data store, one Node.js server for both API and user interface, and npm to install, build and start. These are the choices made within that.

| Choice | Reason |
| --- | --- |
| No specific hosting provider: a Node.js process and a PostgreSQL database, configured by `DATABASE_URL` and `PORT` | No host has been chosen, so nothing should depend on one |
| Node.js 22 | It is the version installed |
| PostgreSQL 16 | It is the version installed |
| Fastify 5 for the server | A typed server framework with request validation built in |
| Plain SQL through `pg`, no ORM | The data model is small, and SQL keeps the ordering of lists and cards explicit |
| Table changes as numbered SQL files, applied at server start | The design has the server prepare its own tables |
| Passwords hashed with scrypt | Built into Node.js, so no extra dependency |
| Sessions stored in PostgreSQL, identified by a cookie | PostgreSQL is the only data store, and a logout ends the session on the server |
| React 19 | Larger ecosystem than Svelte, including drag-and-drop libraries |
| Single-page app built with Vite, served by the same server | The app sits behind a login, so server rendering adds little |
| `@dnd-kit/core` with `@dnd-kit/sortable` for drag and drop | The stable line of dnd-kit; its successor `@dnd-kit/react` is still 0.x |
| Plain CSS with CSS Modules, no component library | Few screens, and full control over how they look on a phone |
| One package for server and browser code | One application, built and run together |
| Vitest for code and API tests, Playwright for the screens | Vitest shares Vite's configuration, and drag and drop needs a real browser |

## Consequences

- Node.js 22 reaches [end of life on 30 April 2027](https://github.com/nodejs/Release/blob/main/schedule.json). Moving to a newer version is due by then.
- Query results are typed by hand, and the compiler cannot check them against the tables.
- The stable dnd-kit packages were last published in December 2024.
- Dialogs, menus and form controls are built in this repository.
