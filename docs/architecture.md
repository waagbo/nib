# Architecture

Teams keep their work on boards with lists and cards. A React single-page app talks JSON to one Fastify server, which
also delivers the app and keeps everything in PostgreSQL.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Browser app** (`src/client`): the screens and drag and drop. It reads a board again after each change.
- **Accounts** (`src/server/auth.ts`): sign-up, login, sessions, and the limits on attempts.
- **Boards, lists, cards** (`src/server/boards.ts`, `lists.ts`, `cards.ts`): the requests, their input rules and the order.
- **Board access** (`src/server/access.ts`): finds the board behind a request, checks membership and locks the board.
- **PostgreSQL** (`migrations`): the only data store.

## Main flow

1. The browser app sends a change, such as moving a card, with the session cookie.
2. Accounts finds who is logged in.
3. Board access opens a transaction, locks the board and checks that the person is a member.
4. The change is made and the positions are renumbered, then committed.
5. The browser app reads the board again.

## Rules

- A board and what is on it is reached only through Board access, so changes to one board happen one at a time.
- The server applies new numbered files in `migrations` when it starts. An applied file is never edited.
- Both sides take the shapes of what the API sends from `src/shared/types.ts`.

## Security

![Security](architecture/security.drawio.svg)

- **Access**: anyone can sign up. Members read a board and change its lists and cards, and can leave it. Only the owner
  renames or deletes it, and invites or removes members. To everyone else it does not exist.
- **Identity**: email and password, then a session cookie (`HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS) that lasts
  30 days. Accounts checks both. The API takes JSON bodies only. Emails are not verified.
- **Sensitive data**: passwords are stored as salted `scrypt` hashes and session tokens as SHA-256 hashes. Names and
  emails are shown to fellow members, and an owner can find the name behind an email by inviting it.
- **Secrets**: the database password reaches the server in `DATABASE_URL`.
