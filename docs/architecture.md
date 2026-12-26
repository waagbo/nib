# Architecture

A team keeps its work on shared boards of lists and cards. One Node.js server delivers the web app and a JSON API, and keeps everything in PostgreSQL. The web app sends each change to the API, then reads the board again.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (`src/web`): the screens, and drag and drop.
- **Server entry** (`src/server`: `main.ts`, `app.ts`, `schema.ts`): prepares the tables, serves the built web app and passes `/api` requests on.
- **Accounts** (`src/server/auth.ts`): sign-up, login, logout and sessions.
- **Boards** (`src/server/routes`, `access.ts`, `positions.ts`): boards, members, lists and cards, and who may touch them.
- **Shared** (`src/shared`): the API's types, input limits, and the date and order rules.
- **PostgreSQL**: the only data store.

## Main flow

Moving a card:

1. The web app shows the card in its new place and sends `POST /api/cards/:id/move`.
2. Accounts finds who sent it from the session cookie.
3. Boards locks the board, checks that the person is a member, and renumbers the cards.
4. The web app reads the board again, and shows what was stored.

## Rules

- A change to something on an existing board goes through `onBoard`, which locks the board and checks membership. Changes to one board therefore happen one at a time.
- Positions run 0, 1, 2, … without gaps, and are written only by `positions.ts`.
- The tables are defined in `schema.ts` and created at start. It adds missing tables, but does not alter existing ones.

## Security

![Security](architecture/security.drawio.svg)

- **Access**: anyone may sign up and log in. A signed-in person makes boards and sees those they are on. Members read and change a board, and may leave it. Only the owner invites, removes others and deletes the board. To everyone else the board does not exist.
- **Identity**: email and password, checked by Accounts. It gives a random session token in an `HttpOnly`, `SameSite=Lax` cookie that lasts 30 days or until logout, marked `Secure` over HTTPS. Changes that a browser says come from another site are refused.
- **Sensitive data**: names and emails, which fellow members see, and board content. Passwords are stored as salted scrypt hashes, session tokens as SHA-256 hashes.
- **Secrets**: the database password, in `DATABASE_URL` in the server's environment.
