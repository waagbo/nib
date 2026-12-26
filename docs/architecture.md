# Architecture

Taskboard is a web app for the shared boards of a team. The web app runs in the browser and calls the API of one Node.js server. The server keeps all data in PostgreSQL.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (`src/web`): shows the screens in the browser.
- **HTTP API** (`src/server/http`): checks requests, translates results into answers, and sends the web app.
- **Users** (`src/server/users`): sole owner of sign-up, login and sessions.
- **Boards** (`src/server/boards`): sole owner of boards, members, lists and cards, and of the member check. To invite, it asks Users for the user with that email.
- **PostgreSQL**: the only data store.

## Main flow

1. A user drags a card to a new place.
2. The web app sends the move to the HTTP API.
3. The HTTP API gets the user from the session.
4. Boards makes sure that the user is a member, and saves the new order in one transaction.

## Rules

- Each read or change of a board goes through the member check in Boards.
- The server keeps the order of lists and cards. See [ADR 0001](adr/0001-tech-stack.md).

## Security

![Security](architecture/security.drawio.svg)

- **Access**: members see the board and change its lists and cards. Other users get 404. Only the owner renames or deletes it. Only the owner invites users and removes other members. A member can leave.
- **Identity**: a user proves who they are with email and password, then with a session cookie. Users checks both. The server refuses changes from another origin. Users limits failed logins and sign-ups from one address, and keeps the counts in memory. Behind a reverse proxy, `TRUST_PROXY` makes the server read the client address from the proxy. Sign-up is open, see [ADR 0002](adr/0002-open-signup-without-email-verification.md).
- **Sensitive data**: emails, password hashes and hashes of session tokens are in PostgreSQL. Members see the names and emails of the other members.
- **Secrets**: `DATABASE_URL` comes from the environment of the server.
