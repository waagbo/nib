# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Run

You need Node.js 22 and PostgreSQL 16, with an empty database.

```sh
npm install
npm run build
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

The app is then at <http://localhost:3000>. Set `PORT` to use another port. The server prepares its tables when it starts.
