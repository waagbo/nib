# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Run

You need Node.js 22 (22.18 or later to run the tests) and PostgreSQL 16.

```sh
npm install
npm run build
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

Then open <http://localhost:3000>. The server creates and updates its own tables.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Address of the PostgreSQL database. Required. |
| `PORT` | Port to listen on. 3000 when not set. |
| `TRUST_PROXY` | Set to `true` only behind a reverse proxy. The server then believes the proxy about HTTPS and client addresses. Off when not set. |

## Test

The tests need a PostgreSQL database. They use `TEST_DATABASE_URL`, or else `DATABASE_URL`, and work in schemas of their own (`test_…`), which they remove afterwards. Its user must be allowed to create schemas and functions.

```sh
npx playwright install chromium   # once, for the browser tests
npm test                          # type check, API tests and browser tests
npm run test:api                  # API tests only
npm run test:browser              # build, then browser tests (port 3100 must be free)
```
