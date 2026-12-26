# Architecture

Taskboard lets a team keep its work on shared boards. A web app in the browser calls one server, and the server keeps all data in PostgreSQL. A part with the mark "planned" does not exist yet.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (`src/web`): shows the screens. The server delivers its files.
- **HTTPS proxy** (planned): supplies HTTPS. The hosting platform or a separate proxy does this.
- **Server** (`src/server`): one Node.js process with these two parts:
  - **Accounts**: sign-up, login, logout and sessions.
  - **Boards**: boards, members, lists and cards. It does the access checks.
- **PostgreSQL**: the only data store.

## Main flow

1. A person signs up or logs in, and the server sets a session cookie.
2. The web app asks the server for a board.
3. The server checks the session and the membership, and sends the board.
4. A member drags a card, and the server saves the new order in one transaction.

Without an HTTPS proxy, the web app calls the server directly. `TRUST_PROXY` names the proxies that the server trusts.

## Rules

- The server does each access check. The web app is not trusted.
- The web app and the server share the API types in `src/shared`. See [ADR 0001](adr/0001-tech-stack.md).

## Security

![Security](architecture/security.drawio.svg)

- **Access**:
  - Anyone can sign up and log in. The server does not verify email addresses.
  - A user can create boards and see the list of their own boards.
  - A member can see a board, change its lists and cards, and see the email addresses of its members.
  - A member who is not the owner can leave.
  - Only the owner can rename or delete the board, and invite or remove members. Rename and delete are planned. Other members get 403.
  - A person who is not a member gets 404 for the board and everything on it.
- **Identity**:
  - A password of 8 to 128 characters, then a session cookie. The cookie is `HttpOnly` and `SameSite=Lax`.
  - The cookie is `Secure` when the request came over HTTPS, also through a trusted proxy.
  - A session stops at logout, or after 30 days without use.
  - After 10 failed logins in 15 minutes for one email from one client address, the server refuses more attempts for a time.
  - The API accepts only JSON bodies.
- **Sensitive data**: email addresses, password hashes (`scrypt`) and session tokens. The database keeps only a hash of each token. For the limit, it also keeps the email and client address of failed logins.
- **Secrets**: `DATABASE_URL` comes from the environment of the server.
