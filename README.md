# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Run the app

You need Node.js 22.18 or later and PostgreSQL.

1. Make an empty database.
2. Set `DATABASE_URL` to its address, for example `postgres://user:password@localhost:5432/taskboard`.
3. To use a port other than 3000, set `PORT`.
4. Run `npm install`.
5. Run `npm run build`.
6. Run `npm start`.
7. Open `http://localhost:3000`, or the port that you set.

The server makes its tables when it starts.

## Test the app

See [docs/testing.md](docs/testing.md).
