# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Run

Taskboard needs Node.js 22 and PostgreSQL 16.

```sh
npm install
npm run build
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

| Setting | Default | What it sets |
| --- | --- | --- |
| `DATABASE_URL` | none, required | The PostgreSQL database. The server makes its own tables in it. |
| `PORT` | 3000 | The port to listen on. |
| `LOGIN_ATTEMPT_LIMIT` | 10 | Failed logins for one email within 15 minutes before 429. |

Outside your own computer, serve it over HTTPS through a proxy that keeps the `Host` header and sets `X-Forwarded-Proto`.

## Test

The test types and what they cover are in [docs/testing.md](docs/testing.md). How the parts fit together is in [docs/architecture.md](docs/architecture.md).
