# Tech stack

Taskboard is a small web app for a team's shared boards. The [design](../design.md) fixes TypeScript for server and browser, PostgreSQL as the only data store, and one Node.js server that delivers the API and the user interface. Its reasons are not stated there, so we assume: one language across the app, and as little as possible to run. The choices below fill in the rest.

| Choice | Reason |
| --- | --- |
| Node.js 22, TypeScript 7 | Node 22 is the version installed. Its support [ends 2027-04-30](https://github.com/nodejs/Release/blob/main/schedule.json), so an upgrade is due soon. |
| PostgreSQL 16 | The version installed. |
| Plain SQL through `pg`, no ORM; numbered SQL migrations applied at startup | The data model is small. Queries and result types are written by hand. |
| Fastify 5 | One server for the API and the built UI. |
| React 19, built with Vite | Widely known, and works with the drag-and-drop library. Changing it means rewriting the UI. |
| `@dnd-kit/core` 6 for drag and drop | Has [mouse, touch and keyboard input](https://github.com/dnd-kit/docs/blob/master/api-documentation/sensors/README.md), needed on phones. `@dnd-kit/react` is still at 0.x. |
| Sessions in PostgreSQL behind an HttpOnly cookie; passwords hashed with Node's `scrypt` | No outside login service to depend on. |
| CSS Modules, no component library | Controls are styled by hand. |
| One `package.json` for server and browser code | The app is small. |
| Vitest for server and UI, Playwright for browser flows | Run locally. No CI until the repository has a remote. |
| No hosting provider chosen | A plain Node.js process that any host with PostgreSQL can run, with no hosting-specific code. |
