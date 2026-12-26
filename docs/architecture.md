# Architecture

Taskboard is a shared board app: a web app in the browser talks JSON to one Node.js server, which also delivers it and keeps everything in PostgreSQL. None of it is built yet. See [the design](design.md) and [ADR 0001](adr/0001-tech-stack.md).

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **Web app** (planned): the screens and drag and drop.
- **Server** (planned): delivers the web app and the JSON API.
- **Accounts** (planned): sign-up, login and sessions; alone handles passwords.
- **Boards** (planned): boards, members, lists and cards; alone decides their order.
- **PostgreSQL** (planned): the only data store.

## Main flow

1. A user signs up or logs in, and Accounts starts a session (planned).
2. The web app loads a board, and Boards checks that the user is a member (planned).
3. The user drags a card, and Boards saves the new order in one transaction (planned).

## Security

![Security](architecture/security.drawio.svg)

- **Access** (planned): anyone may sign up and log in; a user may create boards; a member may see a board and edit its lists and cards, and leave it; only the owner may rename or delete it, and invite or remove members. Non-members get 404.
- **Identity** (planned): email and password, then a server-side session in an `HttpOnly`, `SameSite=Lax` cookie, `Secure` in production, ending 30 days after last use or at logout. Failed logins and sign-ups are rate limited. Emails are not verified, see [ADR 0002](adr/0002-invites-trust-unverified-emails.md).
- **Sensitive data** (planned): passwords, kept only as salted `scrypt` hashes; session IDs; names and emails, seen by fellow board members.
- **Secrets** (planned): `DATABASE_URL`, read from the server's environment.
