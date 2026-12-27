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

## Run in a container

You need Docker, and PostgreSQL 16 with an empty database that the container can reach.

```sh
docker build -t taskboard .
docker run -d --name taskboard -p 3000:3000 \
  -e DATABASE_URL=postgres://user:password@db.example.com:5432/taskboard taskboard
```

The app is then at <http://localhost:3000>. `docker logs taskboard` shows what the server says, and `docker stop taskboard` stops it.

Inside a container, `localhost` is the container itself. For a PostgreSQL on the same Linux machine, let the container use the machine's network. The server then listens on the machine's port `PORT`, and `-p` is not needed:

```sh
docker run -d --name taskboard --network host \
  -e DATABASE_URL=postgres://user:password@localhost:5432/taskboard taskboard
```

With Docker Desktop, keep `-p 3000:3000` and name the machine `host.docker.internal` in `DATABASE_URL`.

The optional settings below are passed with `-e` too. To use another port than 3000, set both sides, for example `-e PORT=8080 -p 8080:8080`.

The image holds the built app and its production dependencies, and runs on Node.js 22 as a user that is not root. It serves plain HTTP, so put a proxy in front of it for HTTPS.

## Optional settings

| Variable | Default | Meaning |
| -------- | ------- | ------- |
| `LOGIN_ATTEMPTS` | `10` | After this many wrong passwords for one email from one network address within 15 minutes, login for that pair is paused. The count is lost when the server restarts. |
| `TRUST_PROXY` | `false` | Set to `true` when exactly one proxy stands in front of the server. The pause then counts the visitor's address, which the proxy adds to `X-Forwarded-For`, and not the address of the proxy. Only the proxy must be able to reach the server: anyone who reaches it directly can claim any address. |

A session ends on logout, or after 30 days without use.
