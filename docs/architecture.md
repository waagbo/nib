# Architecture

Taskboard lets a team keep its work on shared boards. One Node.js server sends the web app to the browser and answers its JSON API. PostgreSQL keeps all data.

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (`src/web`): the screens. It shows a moved card at once and puts it back if the server refuses.
- **HTTP server** (`src/server/app.ts`, `security.ts`, `errors.ts`): sends the web app, adds security headers and turns errors into answers.
- **Accounts** (`src/server/accounts.ts`, `sessions.ts`, `passwords.ts`, `attempts.ts`): signup, login, logout and the limit for failed logins.
- **Boards** (`src/server/boards.ts`, `lists.ts`, `cards.ts`, `access.ts`, `positions.ts`): boards, members, lists, cards and their order.
- **Database access** (`src/server/db.ts`, `migrations`): connections, time limits, transactions and the tables.
- **PostgreSQL**: the only data store.

## Main flow

1. A member drags a card, and the web app shows it in its new place.
2. The web app sends the move. The HTTP server refuses it if it comes from another site.
3. Accounts finds the user of the session.
4. Boards locks the board, makes sure that the user is a member, and renumbers the cards in one transaction.
5. The web app reads the board again, which also shows the changes of others.

## Rules

- Each change to a board, its members, lists or cards must use `onBoard` or `onItem`, which lock the board. Thus changes to one board happen one at a time.
- The database makes sure that a card stays on its board, and that its assignee is a member.
- No database call waits longer than 10 seconds. A database that does not answer gives 503.
- The server applies the numbered files in `migrations` when it starts. Do not change a file that a database already has.
- The stack is in [ADR 0001](adr/0001-tech-stack.md).

## Security

![Security](architecture/security.drawio.svg)

- **Access**: anyone can sign up and log in. All other API requests need a session. Only members see a board. Only the owner can delete it, invite members and remove others.
- **Identity**: email and password, then a session cookie (`HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS) that lasts 30 days. The server refuses changes that a browser sends from another site.
- **Sensitive data**: PostgreSQL keeps names, emails and boards. It keeps passwords only as scrypt hashes, and session tokens only as SHA-256 hashes.
- **Secrets**: the database password is in `DATABASE_URL`, which the server reads from the environment.
