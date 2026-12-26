# Architecture

A team keeps its work on shared boards of lists and cards. One Node.js server delivers the browser app and a JSON API, and keeps everything in PostgreSQL.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Browser app** (`src/client`): the screens and drag and drop. It shows a change at once, then reads the board again.
- **Web server** (`src/server/app.ts`): serves the browser app, routes `/api`, and turns errors into answers.
- **Accounts** (`src/server/auth.ts`): sign up, log in, log out and the session check.
- **Boards** (`src/server/boards.ts`, `lists.ts`, `cards.ts`): boards, members, lists, cards and their order.
- **Board access** (`src/server/access.ts`): locks a board and checks membership before anything on it is read or changed.
- **Database** (PostgreSQL): the only data store. The server makes its tables when it starts.

## Main flow

1. A member drags a card, and the Browser app shows it in its new place.
2. It sends `POST /api/cards/:id/move`, and Accounts checks the session.
3. Board access locks the board and checks that the user is a member.
4. Boards moves the card and renumbers the lists it left and joined, in one transaction.
5. The Browser app reads the board again.

## Rules

- A request about one board goes through Board access, so changes to a board happen one at a time.
- Positions in a list or a board are 0, 1, 2 … without gaps.
- Browser and server share the data types in `src/shared`.

## Security

![Security](architecture/security.drawio.svg)

- **Access**: any signed-in user makes boards. Only members see or change a board, and others get "not found". Members rename it, invite others and may leave. Only the owner deletes it or removes others.
- **Identity**: email and password at log in, then a session cookie (HttpOnly, SameSite=Lax, Secure over HTTPS) that lasts 30 days. Accounts checks both.
- **Sensitive data**: names, emails and board content, in the Database. Passwords are stored as salted scrypt hashes, session tokens as SHA-256 hashes.
- **Secrets**: the database password, in `DATABASE_URL`, read from the environment.
