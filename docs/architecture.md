# Architecture

Taskboard is a web app where a team keeps its work on shared boards. The web app in the browser calls one Node.js server, and the server keeps all data in PostgreSQL.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (`src/web`): shows the screens and sends each change to the server.
- **HTTPS proxy** (planned): ends HTTPS on a public host. It is not part of this repository.
- **Server** (`src/server`): the one Node.js process, which contains API, Accounts and Boards.
- **API**: serves the web app and checks the form of each request. It applies the rate limits and sends the Content Security Policy.
- **Accounts**: alone reads and writes users, passwords and sessions.
- **Boards**: alone reads and writes boards, members, lists and cards. It decides who can see or change them, and keeps their order.
- **Database**: PostgreSQL, the only data store.

## Main flow

1. The web app sends a change, with the session cookie, to the API.
2. The API asks Accounts which user the session belongs to.
3. Boards makes sure that the user can make the change, and saves it in one transaction.
4. The web app shows the answer of the server.

## Rules

- Only Boards decides who can see or change a board.
- The server sends no email. See [ADR 0002](adr/0002-open-sign-up-without-email.md).

## Security

![Security](architecture/security.drawio.svg)

- **Access**: anyone can sign up. Only a member sees a board, adds lists, and adds, edits, moves and deletes cards. A member also renames, moves and deletes lists, and can leave. Only the owner renames or deletes the board, and adds or removes other members. Rate limits and caps apply to all of them.
- **Identity**: a user logs in with email and password. After that, Accounts accepts a session cookie that expires after 30 days. The server does not verify email addresses.
- **Sensitive data**: names, emails and board content are in the database. Passwords are stored as `scrypt` hashes, and session tokens as hashes.
- **Secrets**: the database password is part of `DATABASE_URL`, which the server reads from the environment.
