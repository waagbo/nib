# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

So far you can sign up, log in and log out; create, rename and delete boards; add, rename,
reorder and delete a board's lists; add, edit and delete cards, with a description, a due
date and an assignee, and see which are overdue; drag cards within and between lists (on a
phone, press and hold first), or move an open card with "Move to list"; and, as a board's
owner, invite and remove its members. Other members can leave a board.

## Run it

You need Node.js 22.12 or newer and a PostgreSQL database.

```sh
npm install
npm run build
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

Then open <http://localhost:3000>.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | The PostgreSQL database. Required. |
| `PORT` | The port to listen on. 3000 when not set. |

The server prepares its own tables when it starts, so there is no separate database step.

It speaks plain HTTP. To serve it over HTTPS, put it behind a proxy that sends
`X-Forwarded-Proto`; the login cookie is then marked secure.

## Test it

```sh
npx playwright install chromium   # once, for the browser tests
npm run typecheck
npm test                          # both sets of tests
```

The tests need a real PostgreSQL, given by `TEST_DATABASE_URL` or else `DATABASE_URL`.
They work in schemas of their own (named `test_…`), which they create and drop, so the
role needs `CREATE` on the database. Existing tables are not touched.

- `npm run test:api` tests the HTTP API (`tests/api`).
- `npm run test:browser` builds the app and tests it in Chromium at desktop and phone size
  (`tests/browser`). It uses port 3100.
