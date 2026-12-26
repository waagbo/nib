# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Run the app

You must have Node.js 22.12 or a later version, and a PostgreSQL database.

```sh
npm install
npm run build
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

Then open <http://localhost:3000>.

| Variable | Use |
| --- | --- |
| `DATABASE_URL` | The URL of the PostgreSQL database. It is necessary. |
| `PORT` | The port of the server. The default is 3000. |

When the server starts, it prepares its own tables.

## Run the tests

The tests use the database in `DATABASE_URL`. Each test file makes its own schema, and drops it at the end. The browser tests do the same. Thus the tests do not change other data. The database role must have the `CREATE` permission on the database.

```sh
npm run typecheck
npm test
```

The browser tests need Chromium. Install it one time:

```sh
npx playwright install chromium
```

If Chromium does not start because system libraries are absent, add `--with-deps` to this command.

Then run the browser tests:

```sh
npm run test:e2e
```

This command builds the app and starts it on port 3100. If that port is not free, set `E2E_PORT` to a different port.
