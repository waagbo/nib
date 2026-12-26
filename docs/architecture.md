# Architecture

Taskboard lets a team keep its work on shared boards. A web app in the browser calls a JSON API on one Node.js server, which also delivers the web app and keeps everything in PostgreSQL. All of it is planned.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (`src/web`, planned): the screens, including drag and drop.
- **Accounts** (`src/server/accounts`, planned): sign-up, login and sessions. Alone handles passwords.
- **Boards** (`src/server/boards`, planned): boards, members, lists and cards. Alone decides who may see or change a board, and the order of lists and cards.
- **PostgreSQL** (planned): the only data store.

## Main flow

1. A user logs in, and Accounts sets a session cookie (planned).
2. The web app asks Boards for a board with everything on it (planned).
3. The user drags a card, and the web app sends the move (planned).
4. Boards checks membership and reorders the cards in one transaction (planned).

## Rules

- The web app and the server share the API's types (planned). See [ADR 0001](adr/0001-tech-stack.md).

## Security

![Security](architecture/security.drawio.svg)

- **Access** (planned): a visitor may only sign up or log in. A signed-in user may create boards and list their own. A member sees a board, edits its lists and cards, and may leave. Only the owner renames or deletes it, and invites or removes members. Outsiders get 404.
- **Identity** (planned): email and password, then a random session ID in an `HttpOnly`, `SameSite=Lax` cookie, `Secure` over HTTPS, lasting 30 days from last use. Accounts checks both and limits failed logins. Emails are not verified. See [ADR 0002](adr/0002-unverified-sign-up-and-immediate-invites.md).
- **Sensitive data** (planned): names, emails and board contents, in PostgreSQL. Passwords are kept only as scrypt hashes, and session IDs only hashed.
- **Secrets** (planned): `DATABASE_URL`, read from the environment.
