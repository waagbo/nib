# Architecture

Taskboard is a web app for the shared boards of a team (planned). The web app in the browser calls one server. The server keeps all data in PostgreSQL.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (planned): shows the screens and sends each change to the server.
- **Server** (planned): delivers the web app and the API, and makes its own tables when it starts.
- **Accounts** (planned): does sign-up, login, logout and sessions.
- **Boards** (planned): does boards, members, lists and cards. Only Boards decides who can see or change a board.
- **PostgreSQL** (planned): the only data store.

## Main flow

1. A user logs in, and Accounts makes a session (planned).
2. The web app gets a board from Boards (planned).
3. The user drags a card, and Boards saves the new order in one transaction (planned).

## Rules

- PostgreSQL is the only data store (planned). See [ADR 0001](adr/0001-tech-stack.md).

## Security

![Security](architecture/security.drawio.svg)

- **Access** (planned): anyone can sign up. A user can make boards. A member can see the board, rename it, and change its lists and cards. Only the owner can delete the board, invite members and remove them.
- **Identity** (planned): a user logs in with an email and a password, and then a session cookie identifies the user. After 10 failed logins in 15 minutes for one email and address, Accounts refuses more.
- **Sensitive data** (planned): names, emails, board contents, password hashes (scrypt) and session hashes are in PostgreSQL.
- **Secrets** (planned): the server reads the database password in `DATABASE_URL` from the environment.
