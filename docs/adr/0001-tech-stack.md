# Tech stack

Taskboard is a small web app with four screens and a small data model. We use common tools and few dependencies.

| Area | Decision | Reason |
| --- | --- | --- |
| Language and runtime | TypeScript on Node.js 22 | One language covers the server and the browser, which can share the API types. Node.js 22 is the installed version. |
| Data store | PostgreSQL, and no other data store | The data is relational, and card moves need transactions. |
| Server framework | Fastify | It [checks request bodies against a schema](https://github.com/fastify/fastify/blob/main/docs/Reference/Validation-and-Serialization.md), which is useful for a JSON API. |
| Browser framework | React, built with Vite into static files that the Node.js server delivers | React has a wide choice of libraries for drag and drop. |
| Database access | SQL that we write, with the `pg` driver. The server applies numbered SQL migration files when it starts. | The data model is small. Card order changes and their transactions stay visible. |
| Logins | Sessions in PostgreSQL, with a cookie. No JWT. | A logout ends the session on the server. |
| Password hashing | `scrypt`, [which is part of Node.js](https://github.com/nodejs/node/blob/v22.x/doc/api/crypto.md) | It adds no dependency. |
| Drag and drop | `@dnd-kit/core` with its sortable add-on | It [supports touch and keyboard input](https://github.com/clauderic/dnd-kit). We prefer it to `@dnd-kit/react`, which is not at version 1.0. |
| Code layout | One package with `src/server`, `src/web` and `src/shared` | The commands to install, build and start stay simple. |
| Styles | CSS Modules | There are only four screens. |
| Tests | Vitest for API tests against a real PostgreSQL. Playwright for a small number of browser tests. | The API tests use the real data store. The browser tests examine actions such as a card drag. |
| Hosting | Not decided. The server needs only `DATABASE_URL` and `PORT`. | A container platform and a private server both stay possible. |

## Consequences

- [Support for Node.js 22 ends on 30 April 2027](https://github.com/nodejs/Release/blob/main/schedule.json). After that date, it gets no security fixes.
- On 26 December 2026, the latest release of `@dnd-kit/core` was 6.3.1. npm showed its last change in December 2024.
- A change of the password hashing method needs a new hash for each password at the next login.
- There is no CI job until the repository has a remote that can run it.
