# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

## Run it

You need Node.js 22 and PostgreSQL 16.

```sh
export DATABASE_URL=postgres://user:password@localhost:5432/taskboard
npm install
npm run build
npm start          # http://localhost:3000, or the port in PORT
```

The server creates and updates its own tables when it starts.

On the public internet, put it behind a proxy that provides HTTPS and connects to it from a loopback or
private address. The server believes `X-Forwarded-For` and `X-Forwarded-Proto` only from such an address.
If the proxy connects from a public one, the session cookie is not marked `Secure`, and everyone behind the
proxy shares one address in the login and sign-up limits.

## Test it

```sh
npx playwright install chromium   # once
npm test
```

The tests use `TEST_DATABASE_URL`, or `DATABASE_URL` when it is not set. They work in schemas of their own
and leave the app's tables alone. Do not point them at a production database.

## Read more

- [Design](docs/design.md): what the app does
- [Architecture](docs/architecture.md): how it is built
- [Testing](docs/testing.md): what is tested, and what is not
