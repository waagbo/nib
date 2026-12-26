# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Running it

Needs Node.js 22.12 or later and a PostgreSQL database.

```sh
npm install
npm run build
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

The server listens on `PORT` (3000 when not set) and creates its own tables.

## Testing

`npm test` runs the API tests. They **drop and recreate** their own database: the one in `TEST_DATABASE_URL`, or else the name in `DATABASE_URL` with `_test` added. The database user must be allowed to create databases.
