# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

## Run it

You need Node.js 22 or newer and a PostgreSQL database.

```sh
export DATABASE_URL=postgres://user:password@localhost:5432/taskboard
npm install
npm run build
npm start          # http://localhost:3000, or the port in PORT
```

The server makes its own tables when it starts. It speaks plain HTTP, so put it behind an HTTPS proxy before others use it.

## Read more

- [Design](docs/design.md)
- [Architecture](docs/architecture.md)
- [Testing](docs/testing.md)
