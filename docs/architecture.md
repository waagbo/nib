# Architecture

A team keeps its work on shared boards. The screens run in the browser and send JSON to one Node.js server. That server also sends the screens, and it keeps all data in PostgreSQL.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Screens** (`src/client`): show boards, hold text that is not saved, show a move before the server answers, and put a failed move back.
- **Web server** (`src/server/app.ts`, `index.ts`): sends the screens, sets security headers on every answer, accepts only JSON bodies and turns errors into status codes.
- **Accounts** (`src/server/routes/accounts.ts`, `sessions.ts`, `passwords.ts`): sign-up, login, the failure limit and sessions.
- **Boards** (`src/server/routes`, `access.ts`, `order.ts`): boards, members, lists and cards, who can see them and their order.
- **Database access** (`src/server/db.ts`, `migrations`): transactions, timeouts and the numbered table changes.
- **PostgreSQL**: all stored data.

## Main flow

1. The user drags a card, and the screens show it in its new place.
2. The screens send `POST /api/cards/:id/move`.
3. Boards locks the board, checks that the user is a member, and renumbers the cards in one transaction.
4. The screens load the board again. If the request failed, the card goes back and a message says why.

## Rules

- A change to the lists, cards or members of a board locks the board first. Thus positions stay unbroken.
- Every database change that has more than one statement uses a transaction.
- A board and everything on it answers "not found" to a user who is not a member.
- A database that does not answer gives a 503 in less than 10 seconds. The timeouts are in `db.ts`.
- The database ends a transaction that stays idle for 5 seconds. Thus a server that vanishes does not keep a board locked.
- The stack is in [ADR 0001](adr/0001-tech-stack.md).

## Security

![Security](architecture/security.drawio.svg)

- **Access**: anyone can sign up. A member can use a board. Only its owner can invite, remove members and delete it.
- **Identity**: a password gives a session cookie for 30 days. Accounts checks it on each request. Logout deletes the session.
- **Sensitive data**: names, emails and board data are in PostgreSQL. It holds scrypt hashes of passwords and SHA-256 hashes of session tokens.
- **Secrets**: the database password is part of `DATABASE_URL`, which the server reads from the environment.
