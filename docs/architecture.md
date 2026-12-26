# Architecture

Taskboard is a web app where a team keeps its work on shared boards. The web app in the browser calls one Node.js server, and the server keeps all data in PostgreSQL. All of this is planned, and no code exists yet.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (planned): shows the screens and sends each change to the server.
- **HTTPS proxy** (planned): ends HTTPS on a public host. It is not part of this repository.
- **Server** (planned): the one Node.js process, which contains API, Accounts and Boards.
- **API** (planned): serves the web app, checks the form of each request and applies the rate limits.
- **Accounts** (planned): alone reads and writes users, passwords and sessions.
- **Boards** (planned): alone reads and writes boards, members, lists and cards. It decides who can see or change them, and keeps their order.
- **Database** (planned): PostgreSQL, the only data store.

## Main flow

1. The web app sends a change, with the session cookie, to the API.
2. The API asks Accounts which user the session belongs to.
3. Boards makes sure that the user can make the change, and saves it in one transaction.
4. The web app shows the answer of the server.

## Rules

- Only Boards decides who can see or change a board (planned).
- The server sends no email. See [ADR 0002](adr/0002-open-sign-up-without-email.md).

## Security

![Security](architecture/security.drawio.svg)

- **Access** (planned): anyone can sign up. A member sees the board, changes its lists and cards, and can leave it. Only the owner renames or deletes the board, and adds or removes other members.
- **Identity** (planned): a user logs in with email and password. After that, Accounts accepts a session cookie that expires after 30 days. The server does not verify email addresses.
- **Sensitive data** (planned): names, emails and board content are in the database. Passwords are stored as `scrypt` hashes, and session tokens as hashes.
- **Secrets** (planned): the database password is part of `DATABASE_URL`, which the server reads from the environment.
