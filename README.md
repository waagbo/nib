# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

## Run it

You need Node.js 22.12 or newer and PostgreSQL 16.

```sh
npm install
npm run build
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

The server creates its own tables when it starts.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | The PostgreSQL database. Required. |
| `PORT` | The port to listen on. 3000 when not set. |
| `TRUST_PROXY` | How many proxies stand in front of the server. 0 when not set. |

Behind a host that provides HTTPS, set `TRUST_PROXY`, usually to `1`. Without it, everyone seems to come from the proxy's address, so they share the limits on logins and sign-ups. Set it only when the server cannot be reached except through that proxy, because otherwise a visitor can make up an address.

## Work on it

Run `npm run dev:server` with `DATABASE_URL` set, and `npm run dev:web` beside it. The second prints the address to open.

- [Design](docs/design.md) and [user story](user-story.md)
- [Architecture](docs/architecture.md)
- [Testing](docs/testing.md)
