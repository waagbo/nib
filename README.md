# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Running it

Needs Node.js 22.12 or newer and a PostgreSQL database.

```sh
export DATABASE_URL=postgres://user:password@localhost:5432/taskboard
npm install
npm run build
npm start        # http://localhost:3000, or set PORT
```

Behind an HTTPS proxy, have it send `X-Forwarded-Proto` so the session cookie is marked `Secure`.

`npm test` runs the API tests against the database in `DATABASE_URL`. They work in temporary schemas of their own and leave existing tables alone.

`npm install` also turns on a pre-commit hook that runs `npm run typecheck`.
