# Feature: Taskboard

Status: ready-for-agent
Category: enhancement

## Problem

A team needs one place to see what work is waiting, under way and done, and to move it along together.

## Solution

A web app with shared boards. A board has lists side by side, a list has cards, and members drag cards as the work moves. The [design](../../docs/design.md) gives the screens, the API and its shapes, and is the specification wherever this outline says nothing.

## Decisions

The stack is in [ADR 0001](../../docs/adr/0001-tech-stack.md), the parts and security in [the architecture](../../docs/architecture.md), and the terms in [the glossary](../../GLOSSARY.md).

### Who may do what

- Only the owner renames or deletes a board, and invites or removes members. Every member may do everything with lists and cards.
- A member may leave a board. The owner can neither leave nor be removed, only delete the board.
- A removed or departed member's cards become unassigned.
- Not signed in: 401. Signed in but not a member: 404 for the board, its lists and its cards, the same as for something that does not exist. A member attempting an owner-only action: 403.
- Inviting someone already a member answers 409, as does the owner leaving or being removed.
- A change to lists or cards checks membership again after locking the board, so a removal cannot be overtaken.

### Identity

- Anyone may sign up. The server may be on the public internet behind a host that provides HTTPS.
- Emails are unique regardless of letter case and are not verified. Inviting an unknown email answers 404 "no user with that email" ([ADR 0002](../../docs/adr/0002-invites-trust-unverified-emails.md)). The member list shows name and email.
- Names (of users, boards and lists) have at most 100 characters, card titles 200, and descriptions 10,000. The API counts Unicode characters; the form fields count as browsers do, so text with emoji reaches a form's limit sooner.
- Passwords have at least 8 characters and no composition rules.
- A session ends 30 days after its last use, or at logout. Its cookie is `HttpOnly`, `SameSite=Lax`, and `Secure` in production.
- Repeated failed logins per email and IP address, and sign-ups per IP address, answer 429. The counters live in the server's memory. No CAPTCHA and no account lockout. The numbers can be tuned. IPv6 clients are counted per /64. A forwarded address is believed only from the proxies in `TRUST_PROXY`.
- Logout without a valid session answers 204 and clears the cookie.

### Behaviour

- Without live updates, changes made from a stale view are applied: the last write wins per field, and a position past the end means last. A change to something deleted answers 404. After any failed change the web app reloads the board.
- A card can only move to a list on its own board.
- Saving a card sends only the fields changed while it was open, so that others' changes to the rest stay.
- A card opens by click or Enter; Space lifts it for keyboard dragging.
- A new board starts with no lists.
- Deleting a board, a list or a card asks for confirmation. Removing a member and leaving a board do not.
- Lists are reordered by dragging their names, with the mouse or from the keyboard with Space, as cards are.
- A card is overdue from the day after its due date on the viewer's calendar, in every list.

### On a phone

- At 40rem wide or less, and on a touch screen 30rem tall or less, the whole page scrolls up and down and the lists scroll sideways inside it, with the next list showing at the edge. A short window used with a mouse keeps the desktop layout.
- Holding a finger on a card or a list name picks it up, and a quick swipe scrolls.
- On touch screens, dragging near an edge scrolls more slowly than the drag and drop library's default, and buttons, cards and list names are at least 44px tall.

### Test seams

[The testing document](../../docs/testing.md) says what the tests cover.

- **HTTP API** (main seam), Vitest against a real PostgreSQL: rules, permissions, ordering, sessions and rate limits. The server takes a controllable clock so that expiry and limits can be tested.
- **Browser**, Playwright: drag and drop, the screens, overdue marking and phone width.

## Out of scope

Labels, comments, attachments, notifications, search and live updates. Sending email, email verification, password reset or change (a forgotten password locks the account out unless someone edits the database), account editing or deletion, ownership transfer, and any notion of a finished card.

## Slices

- [x] **1. Make a board and move a card**: a person signs up, creates a board, adds two lists and a card, drags the card to the other list, and finds it there after a reload.
  - `npm install`, `npm run build` and `npm start` run the app with `DATABASE_URL` and `PORT` (3000 when unset), and the server prepares its tables at startup
  - Sign-up answers 201 and starts a session as described under Identity; an email already taken in any letter case is refused, as is a password under 8 characters
  - My boards lists only the boards the user is a member of; the creator of a board is its owner and a member
  - Lists and cards are added last; only a title is needed for a card
  - Dragging a card within its list or to another list persists the order for everyone who loads the board
  - Moving a card to a list on another board is refused, and a position past the end places it last
  - After a failed change the web app reloads the board
  - Every board, list and card request answers 401 without a session and 404 to a non-member
  - Errors have a fitting status code and the body `{ "error": "..." }`
  - Vitest and Playwright each run against a real PostgreSQL
  - The screens look tidy and are pleasant to use (by hand)
- [x] **2. Log in and out**: a user comes back, logs in, and logs out.
  - `POST /api/login` answers 200 with the user and starts a session, taking the email in any letter case; a wrong password and an unknown email get the same 401
  - `POST /api/logout` answers 204 and ends the session on the server, so the old cookie gets 401; `GET /api/me` answers 200 with the user, or 401
  - A session ends 30 days after its last use: it still works just before, not after, and each use renews the session and its cookie. The server takes a controllable clock
  - Repeated failed logins per email and IP address, and sign-ups per IP address, answer 429, and work again after the window. A host's forwarded address is trusted only when configured
  - The web app offers both log in and sign up, has a log out control, and returns to these when the session ends
  - My boards can be retried when it fails to load
  - The server must not be exposed publicly before this slice lands
- [x] **3. Share a board**: the owner invites people who have signed up, and they work on the board together.
  - `POST /api/boards/:id/members` lets the owner invite by email, in any letter case: 201 with the user, and the board appears on their My boards. An unknown email answers 404 "no user with that email"; inviting someone already a member is refused and changes nothing
  - `DELETE /api/boards/:id/members/:userId` answers 204: the owner removes a member, or a member leaves. The owner can neither leave nor be removed. Someone who is not a member of the board cannot be removed (404)
  - A member does everything with lists and cards; a member attempting to invite or to remove someone else gets 403, a non-member 404
  - A removed or departed member gets 404 for the board at once, and their cards become unassigned
  - The board shows its members with name and email; the owner has invite and remove controls, others a leave control
  - The web app copes with losing access to the board that is open
- [x] **4. Work on a card**: a member opens a card over the board, edits every field, and deletes it.
  - `PATCH /api/cards/:id` changes any of title, description, due date and assignee, and `POST /api/lists/:id/cards` accepts the same fields; an assignee who is not a member is refused, also when removed at the same moment
  - `DELETE /api/cards/:id` answers 204, and the other cards of the list are renumbered from 0
  - A card opens over the board showing every field, and saves or deletes
  - The card on the board shows title, due date (clearly marked from the day after, on the viewer's calendar) and assignee
  - Removing or leaving unassigns that person's cards, shown by a test that assigns through the API
  - The length limits under Decisions are enforced by the API (tested at the last length allowed and the first refused) and by the form fields; they replace the tests that accept 100,000 characters
- [x] **5. Manage boards and lists**: the owner renames and deletes boards; members rename, reorder and delete lists.
  - `PATCH /api/boards/:id` renames (200, the board) and `DELETE /api/boards/:id` answers 204, both for the owner only: 403 for a member, 404 for a non-member
  - `PATCH /api/lists/:id` changes the name and/or position (200, the list): positions count from 0, the others make room, and a position past the end means last
  - `DELETE /api/lists/:id` answers 204, deletes its cards, and renumbers the other lists from 0
  - Deleting a board deletes everything on it
  - A member removed at the same moment changes nothing, and the new routes are in the access tests
  - Names keep to 100 characters, in the API (tested at both edges) and in the form fields
  - The web app has these controls, the board ones for the owner only, and reordered lists keep their order after a reload
  - The web app copes with the open board being deleted, and an open card closes when its list is gone
- [x] **6. Use it on a phone**: the board, its cards and drag and drop work by touch on a narrow screen.
  - Every board action is possible at phone width, among them dragging lists and cards, renaming, and confirming a deletion
  - Dragging and scrolling do not get in each other's way (by hand)
