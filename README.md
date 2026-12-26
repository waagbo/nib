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
| `TRUST_PROXY` | The addresses of your HTTPS proxy. It is optional. |

When the server starts, it prepares its own tables.

## Run the app on a public server

The server speaks HTTP only. A proxy or the hosting platform must supply HTTPS.

Set `TRUST_PROXY` to the addresses from which the proxy connects to the server. Give IP addresses or ranges, with commas between them.

- For a proxy on the same computer, use `TRUST_PROXY=loopback`.
- For a proxy in a private network, give its range, such as `TRUST_PROXY=10.0.0.0/8`.
- The name `uniquelocal` means all private ranges.
- The name `linklocal` means the link-local ranges.

The server does not start with a different value, such as `1` or `true`.

The server then reads the client address from `X-Forwarded-For`. It reads the protocol from `X-Forwarded-Proto`. The proxy must set these two headers.

Give only the addresses of your proxies. A trusted address can give a false client address.

Without `TRUST_PROXY` behind a proxy, two things are wrong:

- The session cookie is not `Secure`.
- All clients have the address of the proxy. Thus one person can block the login of a different person.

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
