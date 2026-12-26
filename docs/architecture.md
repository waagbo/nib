# Architecture

Taskboard lets a team keep its work on shared boards. A browser app calls one Node.js server. The server keeps all data in PostgreSQL. The parts marked (planned) are not built.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Browser app** (`src/web`): shows the screens and does drag and drop. The server delivers it.
- **Server** (`src/server`): one Node.js process that holds Accounts and Boards.
- **Accounts** (`src/server/accounts`): does sign-up and sessions. Login and logout are planned.
- **Boards** (`src/server/boards`): does boards, members, lists and cards. Today it creates them and moves cards, and the creator is the only member it adds. It alone decides who can see or change a board.
- **PostgreSQL**: the only data store.

## Main flow

1. The user signs up, or logs in (planned), and Accounts starts a session.
2. The browser app asks Boards for a board.
3. Boards makes sure that the user is a member.
4. The user moves a card, and Boards saves the new order for all members.

## Rules

- The browser app gets data only through the API.
- Boards checks access on the server for each request.

## Security

![Security](architecture/security.drawio.svg)

- **Access**: anyone can sign up. Members can see a board, add lists and cards, and move cards. Other changes to lists and cards are planned. Only the owner can rename or delete a board, and invite or remove members (planned).
- **Identity**: a user signs up with an email and a password, then a session cookie identifies the user. Accounts checks the cookie. Login with the password, logout, the end of an unused session and the pause after repeated wrong passwords are planned.
- **Sensitive data**: emails, password hashes (`scrypt`), hashes of session tokens and board data, all in PostgreSQL. The members of a board can see the emails of its members.
- **Secrets**: the database password is in `DATABASE_URL`, which the server reads from the environment.
