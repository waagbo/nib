# Architecture

Taskboard lets a team keep its work on shared boards. A single-page web app talks to one Node.js server
through a JSON API. The same server delivers the web app, and PostgreSQL is the only data store.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (`src/web`): the screens and drag and drop. It reads the board again after every change.
- **HTTPS proxy** (the host's, not part of this repository): provides HTTPS and passes on the caller's address.
- **Accounts** (`src/server/auth.ts`, `password.ts`, `limiter.ts`): sign-up, login, logout and sessions.
- **Boards** (`src/server/boards.ts`, `lists.ts`, `cards.ts`): boards, members, lists, cards and their order.
- **Web files** (`src/server/web.ts`): delivers the built web app for every address outside `/api`.
- **Database** (`migrations/`): PostgreSQL. The server applies the numbered SQL files when it starts.

## Main flow

Moving a card:

1. The Web app shows the card in its new place and sends `POST /api/cards/:id/move`.
2. Accounts finds the person from the session cookie.
3. Boards locks the board, checks membership, and renumbers the positions in one transaction.
4. The Web app reads the board again and shows what the server has.

## Rules

- Every change to what is on a board, or to who may be assigned, locks the board first (`access.ts`,
  `items.ts`). Positions then stay 0, 1, 2 without gaps.
- The database itself keeps a card on its board, and clears the assigned person when they stop being a member.
- Routes for boards, lists and cards are registered behind the login check in `app.ts`.
- A migration that has been released is never edited. A change gets the next number.

## Security

![Security](architecture/security.drawio.svg)

- **Access**: anyone may sign up and log in. A member sees the board, sees the other members' names and
  emails, changes lists and cards, and may leave. Only the owner renames or deletes the board, and invites or
  removes members. To everyone else a board does not exist (404).
- **Identity**: email and password, checked by Accounts. Then a session cookie (`HttpOnly`, `SameSite=Lax`,
  `Secure` over HTTPS) that lasts 30 days and ends at logout. Ten failed logins for one email from one address
  in 15 minutes, or 20 sign-ups from one address in an hour, are refused with 429. The API takes only JSON.
- **Sensitive data**: names, emails and card text in the Database. Passwords are stored as salted `scrypt`
  hashes, session tokens as SHA-256 hashes.
- **Secrets**: the database password, in `DATABASE_URL`, read from the environment.
