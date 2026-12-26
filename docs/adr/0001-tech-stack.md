# Tech stack

Taskboard is a small web app for a team. We want few moving parts, a plain `npm install`, `npm run build`, `npm start`, and no tie to a provider.

| Choice | Reason |
| --- | --- |
| TypeScript for server and browser | Set by the [design](../design.md). Assumed reason: one language and shared types. |
| PostgreSQL 16 as the only data store | The design sets PostgreSQL. 16 is the installed version. |
| One Node.js server for API and user interface | Set by the design. Assumed reason: one thing to run. |
| Node.js 22 | The installed version. Its [support ends on 30 April 2027](https://github.com/nodejs/Release/blob/main/schedule.json), so a move to 24 is due before then. |
| Express 5 | Assumed reason: widely known and enough for a small JSON API. |
| `pg` with hand-written SQL, no ORM | Fewer layers for a small data model. Query results are not type-checked against the database. |
| Numbered SQL files applied at server start | The design has the server prepare its own tables, without a separate step or tool. |
| Sessions in PostgreSQL, only a session ID in the cookie | Keeps PostgreSQL the only store, and logout ends the session on the server. |
| Passwords hashed with scrypt from `node:crypto` | Built into Node.js, so no extra dependency or outside login service. |
| React, built with Vite | Widest choice of drag-and-drop libraries. Svelte and Vue were the alternatives. |
| dnd-kit for drag and drop | Assumed reason: works with React and with touch on phones. |
| CSS Modules, no component library | Full control of the look with little to depend on. Buttons, dialogs and forms are built by hand. |
| npm, one `package.json` | The design's run commands use npm, and the app is too small to split. |
| Vitest and Playwright | Vitest for server and logic, Playwright for the screens. |
| No hosting provider yet | The app stays a plain Node.js server configured by `DATABASE_URL` and `PORT`, so it can run anywhere. |
