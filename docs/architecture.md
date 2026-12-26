# Architecture

Taskboard is a shared board app: a web app in the browser talks JSON to one Node.js server, which also delivers it and keeps everything in PostgreSQL. Editing cards and managing boards and lists are not built yet. See [the design](design.md) and [ADR 0001](adr/0001-tech-stack.md).

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (`src/web`): the screens and drag and drop.
- **Server** (`src/server`): delivers the web app and the JSON API.
- **Accounts** (`src/server/accounts.ts`): sign-up, login, logout, sessions and rate limits; alone handles passwords.
- **Boards** (`src/server/boards.ts`): boards, members, lists and cards; alone decides their order.
- **PostgreSQL**: the only data store.

## Main flow

1. A user signs up, or logs in, and Accounts starts a session.
2. The web app loads a board, and Boards checks that the user is a member.
3. The user drags a card, and Boards saves the new order in one transaction.

## Security

![Security](architecture/security.drawio.svg)

- **Access**: anyone may sign up, and log in; a user may create boards; a member may see a board, add lists and cards, move cards, and leave; only the owner may invite and remove members. Non-members get 404. Editing and deleting lists and cards, and the owner alone renaming and deleting the board, are planned.
- **Identity**: email and password, then a server-side session in an `HttpOnly`, `SameSite=Lax` cookie, `Secure` in production, ending 30 days after last use or at logout. Failed logins and sign-ups are rate limited per client address. Emails are not verified, see [ADR 0002](adr/0002-invites-trust-unverified-emails.md).
- **Sensitive data**: passwords, kept only as salted `scrypt` hashes; session IDs; names and emails, seen by fellow board members.
- **Secrets**: `DATABASE_URL`, read from the server's environment.
