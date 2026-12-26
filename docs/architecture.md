# Architecture

Taskboard is a shared task board. A React app in the browser calls a JSON API on one Node.js server, which also delivers the app and keeps everything in PostgreSQL.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Browser app** (`src/web`): the screens and drag and drop. Shows a move at once, sends changes one at a time and then reloads the board.
- **Web server** (`src/server/app.ts`, `main.ts`): delivers the Browser app and the API, and accepts only JSON bodies.
- **Accounts** (`src/server/routes/auth.ts`, `sessions.ts`): sign-up, login, logout and the limits on both.
- **Boards** (`src/server/routes`, `access.ts`, `order.ts`): boards, members, lists and cards, and their order.
- **Database**: PostgreSQL, the only data store. The server applies the numbered files in `src/server/migrations` when it starts.

## Main flow

1. A person drags a card, and the Browser app shows it in its new place.
2. It calls `POST /api/cards/:id/move`, with the session cookie.
3. Boards locks the board, checks that the person is a member, and renumbers the cards.
4. The Browser app reloads the board, so it shows what the server has.

## Rules

- Every change to what is on a board goes through `changeBoard` in `access.ts`, which locks the board and then checks membership.
- Positions count from 0 without gaps, and only `order.ts` renumbers them.
- The API's shapes are in `src/shared/types.ts`, used by both sides.

## Security

![Security](architecture/security.drawio.svg)

- **Access**: anyone may sign up. Members read the board and do everything with lists and cards, and may leave. Only the owner renames or deletes the board, invites and removes. To everyone else the board does not exist (404).
- **Identity**: email and password, checked by Accounts, which gives a 30-day session cookie (`HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS). Logout deletes the session. Emails are not verified.
- **Sensitive data**: names, emails and board contents, in the Database. Passwords are stored as salted `scrypt` hashes and session tokens as SHA-256 hashes. Members of a board see each other's names and emails.
- **Secrets**: the database password, in `DATABASE_URL` in the server's environment.
