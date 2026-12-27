# Architecture

Taskboard lets a team keep its work on shared boards. A browser app calls one Node.js server. The server keeps all data in PostgreSQL. The parts marked (planned) are not built.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Browser app** (`src/web`): shows the screens and does drag and drop. It keeps the tabs of one browser in step on login and logout. The server delivers it.
- **Server** (`src/server`): one Node.js process that holds Accounts and Boards.
- **Accounts** (`src/server/accounts`): does sign-up, login, logout and sessions.
- **Boards** (`src/server/boards`): does boards, members, lists and cards. Today the creator is the only member it adds, and it cannot yet edit or delete a card. It alone decides who can see or change a board.
- **PostgreSQL**: the only data store.

## Main flow

1. The user signs up or logs in, and Accounts starts a session.
2. The browser app asks Boards for a board.
3. Boards makes sure that the user is a member.
4. The user moves a card, and Boards saves the new order for all members.

## Rules

- The browser app gets data only through the API.
- Boards checks access on the server for each request, and before it reads the body of a change.

## Security

![Security](architecture/security.drawio.svg)

- **Access**: anyone can sign up. Members can see a board, add, rename, reorder and delete its lists, and add and move cards. To edit and delete cards is planned. Only the owner can rename or delete a board. To invite and remove members is planned, also for the owner only. A user who is not a member gets 404, and a member who is not the owner gets 403 for an owner action.
- **Identity**: a user gives an email and a password, then a session cookie identifies the user. Accounts checks both. A session ends on logout, or after 30 days without use.
- **Login pause**: after 10 wrong passwords (`LOGIN_ATTEMPTS`) for one email from one network address within 15 minutes, login for that pair pauses. With `TRUST_PROXY`, the address is the one that the one proxy in front of the server reports.
- **Sensitive data**: emails, password hashes (`scrypt`), hashes of session tokens and board data, all in PostgreSQL. The members of a board can see the emails of its members. The server memory holds the emails and addresses of the login pause. The browser app drops unsaved text and moves on logout, or when another user logs in on the tab.
- **Secrets**: the database password is in `DATABASE_URL`, which the server reads from the environment.
