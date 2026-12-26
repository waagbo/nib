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

The server creates its tables when it starts, and listens on port 3000.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | The PostgreSQL database |
| `PORT` | The port, 3000 when not set |
| `TRUST_PROXY` | How many proxies stand in front of the server, 0 when not set |

**Behind a host that provides HTTPS, set `TRUST_PROXY`**, usually to `1`. Without it, everyone appears to come from the
proxy's address, and shares the limits on sign-ups and failed logins. Set it only when the server cannot be reached
except through the proxy, because visitors could otherwise claim any address. The proxy must send
`X-Forwarded-Proto`, which makes the session cookie `Secure`.

One address can make 20 sign-ups an hour. The counts are kept in memory, so run one server process.

How it is put together: [docs/architecture.md](docs/architecture.md). How it is tested: [docs/testing.md](docs/testing.md).
