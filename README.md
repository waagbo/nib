# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

## Set up

You need Node.js 22 and PostgreSQL 16. Create a database for the app:

```sh
createdb taskboard
npm install
npm run build
```

## Start

```sh
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

Open <http://localhost:3000>. The server creates its tables when it starts.

| Variable | Meaning | Default |
| --- | --- | --- |
| `DATABASE_URL` | The PostgreSQL database | none, required |
| `PORT` | The port to listen on | 3000 |
| `LOGIN_MAX_FAILURES` | Failed logins for one email, within 15 minutes, before logins are refused | 10 |

The server speaks plain HTTP. To use HTTPS, put it behind a proxy that ends TLS and sets
`X-Forwarded-Proto`. The session cookie is then marked `Secure`.

## Test

Use a second, empty database. The tests create and drop schemas in it, and they refuse to run
against the database in `DATABASE_URL`.

```sh
createdb taskboard_test
npx playwright install chromium   # once
TEST_DATABASE_URL=postgres://user:password@localhost:5432/taskboard_test npm test
```

## Documents

- [Design](docs/design.md): features, screens and API
- [Architecture](docs/architecture.md)
- [Testing](docs/testing.md)
- [Decisions](docs/adr/)
