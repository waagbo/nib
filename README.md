# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Run it

You need Node.js 22.12 or newer and PostgreSQL 16.

```sh
createdb taskboard
npm install
npm run build
DATABASE_URL=postgres://localhost/taskboard npm start
```

Then open <http://localhost:3000>. Change the database address to fit your PostgreSQL. The server makes its own tables.

| Variable | Meaning |
| -------- | ------- |
| `DATABASE_URL` | The PostgreSQL database. Required. |
| `PORT` | The port to listen on. 3000 when not set. |
| `TRUST_PROXY` | `1` behind a proxy that provides HTTPS. Leave it out otherwise. |

### Stop it

Ctrl+C in the terminal stops it. A script or a service manager must either run the server directly:

```sh
DATABASE_URL=postgres://localhost/taskboard node dist/server/main.js
```

or signal the whole process group of `npm start`. SIGTERM to the `npm start` process alone leaves the server running.

## Test it

The tests need a PostgreSQL database that they can write to, with a role that can create databases. Never give them a database whose data you want to keep. The browser tests use the ports 3187 and 3188.

```sh
createdb taskboard_test
export TEST_DATABASE_URL=postgres://localhost/taskboard_test
npx playwright install chromium
npm test
```

To run a part:

```sh
npm run typecheck
npm run test:api
npm run test:e2e
npx vitest run tests/api/limits.test.ts
npm run build && npx playwright test limits
```

[docs/testing.md](docs/testing.md) says what each type of test covers.

## Deploy it

Anyone who can reach the server can sign up, and the app sends no email. Read [ADR 0002](docs/adr/0002-open-sign-up-without-email.md) first.

Put exactly one proxy in front of the server to provide HTTPS, and start the server with `TRUST_PROXY=1`:

```sh
npm install
npm run build
TRUST_PROXY=1 DATABASE_URL=postgres://localhost/taskboard node dist/server/main.js
```

The proxy must:

- add the visitor's address, without a port, to the end of `X-Forwarded-For`,
- set `X-Forwarded-Proto` to the protocol that the visitor used,
- send plain HTTP visitors to HTTPS.

For nginx, inside the `server` block that has your certificate:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

- **Close the port to everyone but the proxy**, for example with a firewall. The server listens on every IPv4 address. Someone who reaches it directly can claim any address and escape the rate limits.
- Without `TRUST_PROXY=1`, all visitors count as the proxy and share one set of rate limits, and the session cookie is not `Secure`.
- A second proxy or a CDN in front of the proxy has the same effect on the rate limits: all its visitors count as one.
- Run one server process. The rate limits are counted in its memory, and a restart forgets them.

## Limits

| What | At most |
| ---- | ------- |
| Failed logins for one email, from one address | 10 in 15 minutes |
| Login attempts from one address | 100 in 15 minutes |
| Sign-ups from one address | 10 an hour |
| Member additions from one address | 30 an hour |
| Boards that one user owns | 50 |
| Lists, cards and members (the owner included) of one board | 50, 1,000 and 50 |
| One request body | 64 KB |

An IPv6 address counts together with the rest of its /64 network. A rate limit answers 429, and a full cap 409.
