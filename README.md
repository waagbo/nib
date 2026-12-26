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

## Optional settings

| Variable | Default | Meaning |
| -------- | ------- | ------- |
| `LOGIN_ATTEMPTS` | `10` | After this many wrong passwords for one email from one network address within 15 minutes, login for that pair is paused. The count is lost when the server restarts. |
| `TRUST_PROXY` | `false` | Set to `true` when exactly one proxy stands in front of the server. The pause then counts the visitor's address, which the proxy adds to `X-Forwarded-For`, and not the address of the proxy. Only the proxy must be able to reach the server: anyone who reaches it directly can claim any address. |

A session ends on logout, or after 30 days without use.
