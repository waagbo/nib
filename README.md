# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Running it

You need Node.js 22.18 or newer and a PostgreSQL database.

```sh
npm install
npm run build
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

The app is then on <http://localhost:3000> (set `PORT` to change it). The server creates its tables when it starts.

Serve it over HTTPS when it is not on your own machine. Behind a proxy that ends TLS, have the proxy set `X-Forwarded-Proto: https` so that the login cookie is marked `Secure`.

## Developing

With the server running on port 3000, `npx vite` serves the browser code with hot reload. After changing server code, build and restart.

The API tests run the built server against a scratch database, and leave test data in it:

```sh
npm run build
TEST_DATABASE_URL=postgres://user:password@localhost:5432/taskboard_test npm test
```

Without `TEST_DATABASE_URL` the tests are skipped.

## Choices the design left open

- Any member can rename a board, invite people, and work with lists and cards. Only the owner can delete the board or remove other members. Members can leave, and the owner cannot be removed.
- Removing a member unassigns them from the board's cards.
- People who are not members get "404 not found", so they cannot tell which boards exist.
- Passwords are at least 8 characters. A login lasts 30 days.
- A due date has passed when it is before today in the viewer's time zone.
- On a touch screen, press and hold to drag. With a keyboard, Space picks up and drops, and Enter opens a card. Cards can also be moved from the card screen, and lists from their menu.

## Not handled

- There is no limit on repeated login attempts. Add one before putting this on the public internet.
- There is no way to change or reset a password.
