# Tech stack

Taskboard is a small web app for a team's shared boards. We chose a stack with few moving parts and nothing tied to a hosting provider. The design (`docs/design.md`) already fixed TypeScript, one Node.js server and PostgreSQL; where it gives no reason, the reason below is an assumption.

| Area | Choice | Reason |
| --- | --- | --- |
| Language | TypeScript, server and browser | One language and shared types across the API (assumed) |
| Runtime | Node.js 22 | Installed here. [Supported until 30 April 2027](https://raw.githubusercontent.com/nodejs/Release/main/schedule.json) |
| Data store | PostgreSQL 16, the only one | One thing to run and back up (assumed). Installed here, [supported until 9 November 2028](https://www.postgresql.org/support/versioning/) |
| Server | One Node.js process with Fastify, delivering API and UI | A single deployable (assumed); Fastify as the server framework |
| Browser UI | React, built with Vite | Wide choice of drag-and-drop libraries and wide familiarity. Svelte and Vue were the alternatives |
| Database access | Plain SQL through `pg`, no ORM | Fewer layers over a small schema. We write queries and result types by hand |
| Table setup | Numbered SQL files, applied when the server starts | The server must prepare its own tables |
| Login | Sessions in PostgreSQL, identified by a cookie | The design keeps the login in a cookie and PostgreSQL is the only store |
| Passwords | scrypt | Built into Node.js, so no extra dependency |
| Packages | npm, one `package.json` | `npm install`, `npm run build` and `npm start` must be enough |
| Tests | Vitest against a real PostgreSQL | Tests exercise the real SQL |
| Hosting | Any host running a Node.js process or container next to PostgreSQL; provider undecided | Nothing provider-specific, so the choice can wait |

## Consequences

Node.js must be upgraded before 30 April 2027.
