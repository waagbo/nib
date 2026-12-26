# Architecture

Taskboard lets a team keep its work on shared Boards. A web app in the browser calls one Node.js server, and the server keeps all data in PostgreSQL. All of it is planned.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (planned): shows the screens and does drag and drop. The server delivers it.
- **Accounts** (planned): signs up Users, checks passwords and controls sessions.
- **Boards** (planned): controls Boards, Members, Lists and Cards. It does the access check and keeps the order.
- **Database** (planned): PostgreSQL, the only data store.

## Main flow

1. A User logs in, and Accounts sets a session cookie (planned).
2. The User opens a Board, and Boards makes sure that they are a Member (planned).
3. The User drags a Card, and the web app sends the new List and position (planned).
4. Boards saves the order, and the web app loads the Board again (planned).

## Rules

- Only Boards changes the order of Lists and Cards (planned).
- Each request for a Board, a List or a Card goes through one access check (planned).
- The server changes the order of one Board for one request at a time (planned).

## Security

![Security](architecture/security.drawio.svg)

- **Access** (planned): a Member sees the Board and changes its Lists and Cards. A Member can leave. Only the Owner renames or deletes the Board, and invites or removes people. A person who is not a Member gets 404.
- **Identity** (planned): Accounts checks the email and password, and limits failed logins. A session cookie proves who the User is until logout, or for 30 days.
- **Sensitive data** (planned): the Database keeps password hashes (`scrypt`), hashes of session identifiers, emails and Board content.
- **Secrets** (planned): the server reads `DATABASE_URL` from the environment.
