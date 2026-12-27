# Architecture

Taskboard is a web app for the shared boards of a team. The web app in the browser calls one server. The server keeps all data in PostgreSQL.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (`src/web/`): shows the screens and sends each change to the server.
- **Server** (`src/server/`): delivers the web app and the API, and makes its own tables when it starts.
- **Accounts** (`src/server/accounts.ts`): does sign-up, login, logout, sessions and the limit of failed logins.
- **Boards** (`src/server/boards.ts`): does boards, lists and cards. It will let owners manage members (planned). Only Boards decides who can see or change a board.
- **PostgreSQL**: the only data store.

## Main flow

1. A user signs up or logs in, and Accounts makes a session.
2. The web app gets a board from Boards.
3. The user drags a card, and Boards saves the new order in one transaction.

## Rules

- PostgreSQL is the only data store. See [ADR 0001](adr/0001-tech-stack.md).

## Security

![Security](architecture/security.drawio.svg)

- **Access**: anyone can sign up. A user can make boards. A member can see the board and add lists and cards, and move cards. A member will rename the board and edit its lists and cards (planned). Only the owner will delete the board, invite members and remove them (planned).
- **Identity**: a user logs in with an email and a password, and then a session cookie identifies the user. After 10 failed logins in 15 minutes for one email and address, Accounts refuses more.
- **Sensitive data**: names, emails, board contents, password hashes (scrypt) and session hashes are in PostgreSQL.
- **Secrets**: the server reads the database password in `DATABASE_URL` from the environment.
