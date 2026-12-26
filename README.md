# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Run it

Needs Node.js 22.12 or newer and a PostgreSQL database.

```sh
npm install
npm run build
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

The app is served on `PORT` (3000 when unset) and creates its own tables on startup.

## Test it

```sh
npm test
```

This type-checks, builds, and runs the API and browser tests against a real server.
`DATABASE_URL` must be set, and its user needs the right to create schemas: each test
file works in a throwaway schema and drops it afterwards.

`npm install` also sets up a git pre-push hook that runs `npm test`.

The browser tests use the installed Google Chrome. To use Playwright's Chromium instead,
run `npx playwright install chromium` and set `PLAYWRIGHT_CHANNEL=chromium`.
