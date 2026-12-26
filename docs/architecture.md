# Architecture

Taskboard lets a team keep its work on shared boards. A browser app calls one Node.js server. The server keeps all data in PostgreSQL. All parts below are planned.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Browser app** (planned): shows the screens and does drag and drop. The server delivers it.
- **Server** (planned): one Node.js process that holds Accounts and Boards.
- **Accounts** (planned): does sign-up, login and sessions.
- **Boards** (planned): does members, lists and cards. It alone decides who can see or change a board.
- **PostgreSQL** (planned): the only data store.

## Main flow

1. The user signs up or logs in, and Accounts starts a session (planned).
2. The browser app asks Boards for a board (planned).
3. Boards makes sure that the user is a member (planned).
4. The user moves a card, and Boards saves the new order for all members (planned).

## Rules

- The browser app gets data only through the API (planned).
- Boards checks access on the server for each request (planned).

## Security

![Security](architecture/security.drawio.svg)

- **Access** (planned): anyone can sign up. Members can see a board and change its lists and cards. Only the owner can rename or delete it, and invite or remove members.
- **Identity** (planned): a user gives an email and a password, then a session cookie identifies the user. Accounts checks both. Repeated wrong passwords pause the login.
- **Sensitive data** (planned): emails, password hashes (`scrypt`), sessions and board data, all in PostgreSQL.
- **Secrets** (planned): the database password is in `DATABASE_URL`, which the server reads from the environment.
