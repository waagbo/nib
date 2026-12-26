# Architecture

Taskboard is a React single-page app and a Fastify server that keeps everything in PostgreSQL. One Node.js process delivers both the app and the JSON API, and applies the numbered SQL files in `src/server/migrations` when it starts.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (`src/web`): the screens and drag and drop. Sends changes one at a time and reloads the board after them.
- **Accounts** (`src/server/routes/auth.ts`, `sessions.ts`): sign-up, login, logout, and finding who a request comes from.
- **Boards API** (`src/server/routes`): boards, members, lists and cards, and the order of lists and cards.
- **Board access** (`src/server/access.ts`): decides who may see or change a board, and makes changes to one board take turns.
- **PostgreSQL**: the only data store.

`src/shared` holds the types and length limits that the server and the web app both use.

## Main flow

1. A person drops a card, and the web app shows it in its new place at once.
2. It sends `POST /api/cards/:id/move` with the list and the position.
3. Accounts finds the user from the session cookie.
4. Board access locks the board and checks that the user is a member.
5. The Boards API moves the card and numbers both lists again, in one transaction.
6. The web app loads the board again, whether the change worked or not.

## Rules

- Every change to an existing board goes through `changeBoard`, which keeps positions in order and keeps removed members from being assigned.
- A board that someone has no access to answers 404, the same as one that does not exist.

## Security

![Security](architecture/security.drawio.svg)

- **Access**: anyone may sign up and log in. Members see the board and each other's names and emails, and do everything with lists and cards. Only the owner renames or deletes the board and invites or removes others. A member may leave.
- **Identity**: email and password. Accounts checks them, and after that a session cookie that is `HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS and good for 30 days. Logging out deletes the session. Emails are not verified.
- **Limits**: 10 failed logins for one email from one address in 15 minutes, and 20 sign-ups from one address in an hour. Both are counted in memory.
- **Other sites**: the API takes JSON bodies only, and pages may not be framed.
- **Sensitive data**: names, emails and board contents in PostgreSQL. Passwords are kept as salted `scrypt` hashes, session tokens as SHA-256 hashes.
- **Secrets**: the database password, inside `DATABASE_URL`, which the server reads from the environment.
