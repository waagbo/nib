# Feature: Taskboard

Status: done
Category: enhancement

## Problem

A team needs one shared place to see what work there is, who has it and how far it has come.

## Solution

The web app described in [the design](../../docs/design.md). Users sign up, make boards, add their team as members, and drag cards from list to list. It works on a phone, and it can be on the public internet.

## Decisions

[The design](../../docs/design.md) fixes the screens, the API and the data shapes. [ADR 0001](../../docs/adr/0001-tech-stack.md) fixes the technology, and [ADR 0002](../../docs/adr/0002-open-sign-up-without-email.md) covers open sign-up without email. [The architecture](../../docs/architecture.md) shows the parts and the security. Terms come from [the glossary](../../GLOSSARY.md). What follows adds to the design.

### Parts

- **API** serves the web app, checks the form of requests and applies rate limits.
- **Accounts** alone reads and writes users, passwords and sessions.
- **Boards** alone reads and writes boards, members, lists and cards. Every read and change goes through it, and it alone decides who may do it.
- Positions are whole numbers from 0 without gaps. Each change of order renumbers them in one transaction that locks the board.

### Access and accounts

- Only the owner renames or deletes a board and adds or removes other members. Every member can do everything with lists and cards.
- A member can remove themselves. The owner cannot leave or hand over ownership.
- A non-member gets 404 for a board and everything on it. A member who tries an owner-only action gets 403.
- With no live updates, a removed user learns it at their next action or reload.
- Adding a member takes effect at once, and the person must already have signed up. Members see each other's name and email.
- Passwords have at least 8 characters. Emails ignore letter case.
- Sessions last 30 days, and only a hash of the token is stored. Logging out deletes the session.
- The session cookie is `HttpOnly` and `SameSite=Lax`, and `Secure` when the request came over HTTPS.
- Nobody can change their name, email or password, or delete their account. The operator does removals in the database.

### Behaviour

- Deleting is permanent, and the UI asks first.
- Removing a member unassigns their cards on that board.
- A card is saved with a button, and only the changed fields are sent, so that others' changes to other fields stay.
- When an answer is lost or the server fails, the UI says that the outcome is unknown.
- A mouse drag starts after 5 pixels, a touch drag after 250 ms. By keyboard, Enter opens a card and Space picks it up.
- Lists are reordered with ← and → buttons, not by dragging.
- A deleted board and a removal from it both answer 404, so one message covers both.
- The last write wins. A change to something already deleted shows an error and reloads the board.
- A position past the end means last, and a negative one is refused. Cards and lists cannot move to another board.
- A card is overdue from the day after its due date, by the viewer's clock.
- Controls are at least 44 CSS pixels where any pointer is coarse, also on a computer with a touch screen.
- Where the main pointer is coarse, a card opens with the focus on the dialog, not on a field. The rename dialog still focuses its field.
- During a drag, the lists scroll at most 6 pixels a step (about 360 a second at 60 Hz), with a mouse too.
- Up to 40rem wide, the header has the title on its own row, below My boards, the user's name and Log out. A long name is cut short.
- Names have at most 100 characters, card titles 200 and descriptions 10,000, all plain text. Names and titles are trimmed, and a blank one is refused.
- An email has at most 254 characters.

### Errors and failures

- 400 for bad input, 401 for no session or a wrong login, 409 for a duplicate or a full cap, 415 for a body that is not JSON, 429 for a rate limit, 503 when the database cannot be reached.
- With the database down, also at startup, the server stays up, answers 503 and recovers without a restart. It prepares its tables as soon as it can.
- A missing `DATABASE_URL` stops the server with a message.
- Database work times out after 5 seconds in total for one request, and requests from the browser after 10. A request whose body does not arrive within 10 seconds gets 408.
- An answer the browser cannot read counts as a failure.

### Public internet

- A public deployment sits behind a proxy that provides HTTPS. With the optional `TRUST_PROXY=1`, the server trusts exactly one proxy for the protocol and the visitor's address.
- Rate limits per address: 10 failed logins per email in 15 minutes, 100 login attempts in 15 minutes, 10 sign-ups an hour, 30 member additions an hour. Counts are in memory.
- An IPv6 address counts together with its /64 network. Windows slide. Sign-ups and member additions count every well-formed request, also a refused or failed one. A login counts as failed until it succeeds or the server fails.
- A client that escapes every emoji as `\u` pairs can exceed 64 KB with a description of the maximum length, and gets 413. The web app does not do this.
- Caps: 50 boards owned per user; 50 lists, 1,000 cards and 50 members per board; 64 KB per request body.
- User text is always shown as plain text, and the server sends a strict Content Security Policy.
- The plain, light design is tidy and pleasant enough, as the user judged on a computer and an emulated phone.
- Sideways-scrolling lists and press-and-hold dragging work on an emulated phone. How they feel on a real phone is not known.

### Testing

No tests exist yet, so there is no prior art. There are two seams:

- **HTTP API** (Vitest, real PostgreSQL): access rules, ordering, validation, limits and database failures.
- **Browser** (Playwright, against `npm start`): the main flows, drag and drop, and what the screens show on failure. It runs with `TRUST_PROXY=1` and gives each test its own visitor address, so the rate limits need no test-only switch.

Tests use `TEST_DATABASE_URL` and refuse to run without it.

## Out of scope

Labels, comments, attachments, notifications, search, live updates, email of any kind (verification, password reset, invitations), account settings, admin screens, undo or archive, CI and the choice of a host.

## Slices

- [x] **1. Move a card on a new board**: a user signs up, creates a board, adds two lists and a card, drags the card to the other list, and finds it there after a reload.
  - `npm install`, `npm run build` and `npm start` run the app on `PORT`, or 3000, and the server prepares its own tables. Starting it again keeps the data.
  - Sign up, log in, log out and `GET /api/me` work as in the design. A taken email, in any letter case, gets 409. A wrong email and a wrong password get the same 401.
  - A user creates a board, sees it on My boards, and adds lists and cards (by title) that appear last.
  - A card can be dragged within its list and to another list, also an empty one. The order is the same after a reload.
  - A user who is not a member does not see the board on My boards, and gets 404 when they read it, add to it or move its cards. Without a session, every request except sign-up and log-in gets 401.
  - A move to another board's list is refused. A position past the end means last, and a negative one gets 400.
  - Moves made at the same time leave positions without gaps or duplicates.
  - With the database down at startup or later, requests get 503, nothing is half-written, and the app works again without a restart. A slow database gets the same answer after 5 seconds.
  - Each screen shows a loading state, an empty state where it can be empty, and a message with a retry when loading fails.
  - A failed or timed-out create keeps the typed text. A failed move puts the card back. The board then shows what the server has.
  - An expired or logged-out session sends the user to the log-in screen.
- [x] **2. Share a board**: the owner adds a user by email, both work on the board, and membership can end.
  - The owner adds a member by email, and the board appears on that user's My boards. An unknown email gets 404, and an existing member gets 409.
  - The board shows its members. The owner removes a member, who then gets 404. A member can leave. The owner cannot be removed.
  - A member who adds or removes someone else gets 403.
  - The UI asks before removing or leaving. A user who is removed while on the board is told and sent to My boards.
  - A failed request shows a message and keeps the typed email.
- [x] **3. Work on a card**: a member opens a card on top of the board, edits every field and deletes it.
  - Title, description, due date and assignee can be changed and cleared, as in the design. Only a member can be the assignee.
  - `POST /api/lists/:id/cards` also takes the other fields, as in the design. Today it ignores them.
  - The card on the board shows its title, its due date (marked when overdue) and its assignee.
  - Removing a member, and leaving, unassign their cards in the same locked change.
  - A card save that finds nothing reloads the board, so lost access is noticed.
  - A failed save keeps the unsaved text, closing with unsaved changes asks first, and so does deleting.
  - A card deleted by someone else gives a message and reloads the board.
- [x] **4. Tidy up boards and lists**: rename and delete boards, and rename, reorder and delete lists.
  - Only the owner renames or deletes a board. Deleting a list or a board deletes what is on it, after a confirmation.
  - The new list order is the same after a reload, with no gaps in positions.
  - A failed change keeps the typed name and shows what the server has. A lost answer is not reported as a certain failure (`outcomeUnknown`), and unsaved names are guarded as on a card (`guardBack`).
- [x] **5. Ready for the public internet**: the app withstands casual abuse by strangers. Do not deploy publicly before this slice.
  - `TRUST_PROXY`, the `Secure` cookie, the rate limits, the caps, the body limit, the 415 answer and the Content Security Policy work as under Decisions.
  - Without `TRUST_PROXY`, a forged forwarding header does not change which address is counted.
  - The browser tests run with `TRUST_PROXY=1` and give each test its own address.
  - Drag and drop still works under the Content Security Policy: `dnd-kit` adds a `<style>` element, which needs its `nonce` option.
  - The UI shows a clear message for a rate limit or a full cap, and keeps the typed text.
  - A description of the maximum length still fits in the body limit, as `JSON.stringify` writes it.
  - The README says how to run the app and its tests, and how to deploy it behind a proxy. It says to stop the server by running `node dist/server/main.js` directly or signalling the process group: SIGTERM to `npm start` alone leaves it running.
- [x] **6. Phone and look**: the board is pleasant to use on a phone and on a computer.
  - **No real phone was tried.** The user accepted the check on an emulated phone (390 px, touch) in place of the one on a real phone: dragging, also to a list off screen, the date field and "Clear date". The user approved the look on a phone and a computer. The checks found two faults, both fixed: the lists scrolled too fast during a drag, and Log out fell to a row of its own.
  - The small list buttons are large enough to tap.
  - On a narrow screen, lists scroll sideways, and press-and-hold starts a drag while a swipe still scrolls.
  - Opening a card on a phone does not cover it with the keyboard at once.
  - Dragging works on a real phone, and so do the date field and "Clear date". (by hand)
  - Under the Content Security Policy, a touch drag works with no violation. Web fonts, `data:` images and inline styles are blocked, and a new static file must be in `/assets/`.
  - The design looks tidy and pleasant. (by hand)
