# Architecture

Taskboard lets a team keep its work on shared Boards. A web app in the browser calls one Node.js server, and the server keeps all data in PostgreSQL.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (`src/web`): shows the screens and does drag and drop. The server delivers it.
- **Accounts** (`src/server/accounts.ts`): signs up Users, checks passwords and controls sessions.
- **Boards** (`src/server/boards.ts`): controls Boards, Members, Lists and Cards. It does the access check and keeps the order.
- **Database**: PostgreSQL, the only data store.

## Main flow

1. A User logs in, and Accounts sets a session cookie.
2. The User opens a Board, and Boards makes sure that they are a Member.
3. The User drags a Card, and the web app sends the new List and position.
4. Boards saves the order, and the web app loads the Board again.

## Rules

- Only Boards changes the order of Lists and Cards.
- Each request for a Board, a List or a Card goes through one access check.
- Changes of the order, the Members and the Cards of one Board operate one at a time.
- An Assignee is always a Member of the Board.

## Security

![Security](architecture/security.drawio.svg)

- **Access**: a Member sees the Board and changes its Lists and Cards. A person who is not a Member gets 404. A Member can leave, but the Owner cannot. Only the Owner invites or removes people. Only the Owner renames or deletes the Board (planned).
- **Identity**: Accounts checks the email and password, and limits failed logins. A session cookie proves who the User is until logout, or for 30 days.
- **Sensitive data**: the Database keeps password hashes (`scrypt`), hashes of session identifiers, emails and Board content.
- **Secrets**: the server reads `DATABASE_URL` from the environment.
