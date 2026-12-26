# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Run it

Needs Node.js 22 and PostgreSQL 16.

```sh
npm install
npm run build
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

The server listens on `PORT` (3000 when it is not set) and makes its own tables.

## Check it

```sh
npm run typecheck
npm run test:api        # HTTP API against a real PostgreSQL
npm run test:browser    # builds, then drives the running server with Playwright
npm test                # both
```

One test file: `npx vitest run tests/api/boards.test.ts`, or `npx playwright test states.spec.ts` after `npm run build`.

The tests make and drop their own databases, so the role in `DATABASE_URL` needs `CREATEDB`.
