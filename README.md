# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

## Run it

Needs Node.js 22.12 or newer and PostgreSQL 16.

```sh
npm install
npm run build
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

The server creates its tables when it starts.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | The database. Required. |
| `PORT` | 3000 when not set. |
| `TRUST_PROXY` | Addresses or ranges of the proxy that provides HTTPS, comma separated. By default, private and local addresses. Set it when the host's proxy connects from a public address, or every visitor seems to come from the proxy. |

## More

- [Design](docs/design.md)
- [Architecture](docs/architecture.md)
- [Testing](docs/testing.md)
