# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Run it

You need Node.js 22.12 or later and PostgreSQL 16, with an empty database for the app.

```sh
npm install
npm run build
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

Then open <http://localhost:3000>. The server creates and updates its own tables when it starts.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | The PostgreSQL database. Required. |
| `PORT` | The port to listen on. 3000 when unset. |

The server listens on all network interfaces, so a phone on the same network can open `http://<your computer's address>:3000`. Sign-up is open to anyone who can reach it. Over plain HTTP, passwords and the session cookie travel unencrypted, so use that only on a network you trust.

## Test it

The tests need a PostgreSQL server where they may create databases. Each run makes its own and drops it afterwards. Point `TEST_DATABASE_URL` at any existing database there:

```sh
export TEST_DATABASE_URL=postgres://user:password@localhost:5432/postgres
npx playwright install chromium   # once, for the browser tests

npm run typecheck
npm test                          # both of the below
npm run test:api                  # the HTTP API, with Vitest
npm run test:e2e                  # builds and starts the app, then drives it in a browser with Playwright
```

The browser tests use ports 3000 and 3100, which must be free. Set `E2E_PORT` to use another in place of 3100.

To run one file: `npx vitest run tests/api/boards.test.ts` or `npx playwright test drag`.
