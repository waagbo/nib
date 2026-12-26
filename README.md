# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Run it

`npm install`, `npm run build`, `npm start`. Testing is described in [docs/testing.md](docs/testing.md).

| Variable | Meaning | When not set |
| --- | --- | --- |
| `DATABASE_URL` | the PostgreSQL database | the server does not start |
| `PORT` | the port to listen on | 3000 |
| `NODE_ENV` | `production` makes the session cookie `Secure` | not `Secure` |
| `TRUST_PROXY` | proxies whose forwarded address is believed: IP addresses, CIDR ranges or names such as `loopback`, comma-separated | none |
| `LOGIN_LIMIT`, `LOGIN_WINDOW_SECONDS` | failed logins per email and client address | 10 per 900 s |
| `SIGNUP_LIMIT`, `SIGNUP_WINDOW_SECONDS` | sign-ups per client address | 20 per 3600 s |

On a public host, set `NODE_ENV=production`, and set `TRUST_PROXY` when a proxy stands in front. Without it every visitor has the proxy's address, so they share the limits, and anyone can block logins for an email for 15 minutes.
