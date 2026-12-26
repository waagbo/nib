# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

## Run it

Needs Node.js 22 or newer and a PostgreSQL database.

```sh
export DATABASE_URL=postgres://user:password@localhost:5432/taskboard
npm install
npm run build
npm start          # http://localhost:3000, or set PORT
```

The server creates its tables when it starts. It speaks plain HTTP, so put it behind a TLS proxy that sets `X-Forwarded-Proto` when others can reach it.

## Who may do what

Members of a board can rename it and change its lists and cards. Only the owner (who made it) can invite people, remove them and delete the board. Anyone else can leave.

## Use it

Drag cards with the mouse, or press and hold on a phone. With the keyboard, Space picks a card up and puts it down, the arrows move it, and Enter opens it. Lists are reordered with the arrows in their heading.

## More

- [Design](docs/design.md)
- [Architecture](docs/architecture.md)
- [Testing](docs/testing.md)
