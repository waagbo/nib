# Feature: taskboard

Status: done
Category: enhancement

## Problem

A team has no shared place to see its work and to move it along.

## Solution

The app in [the design](../../docs/design.md): shared boards with lists and cards that members drag from list to list. The design holds the screens, the API table and the data shapes. This outline adds what the design leaves open.

## Decisions

The [architecture and security](../../docs/architecture.md), the [tech stack](../../docs/adr/0001-tech-stack.md) and [open sign-up](../../docs/adr/0002-open-signup-without-email-verification.md) apply.

### Access

- A user who is not a member gets 404 for a board and everything on it. A member who tries an owner-only action gets 403. No session gives 401.
- Only the owner renames or deletes the board, invites users and removes other members. All members change lists and cards, and can delete a list with its cards.
- The owner is a member and cannot be removed or leave (400). Other members can leave by removing themselves. There is no ownership transfer.
- An invite takes effect at once. An unknown email gives 404, an existing member 409.
- Members see each other's names and emails.

### Accounts and sessions

- Emails are trimmed and unique ignoring case (sign-up with a used one gives 409). An email has one `@`, no spaces and at most 254 characters. Passwords have 8 to 200 characters. A wrong email and a wrong password give the same 401.
- A session lasts 30 days. Only a hash of its token is stored. Logout ends that session.
- The cookie is HttpOnly and SameSite=Lax, and Secure over HTTPS. The server refuses a changing request from another origin, and a body that is not JSON.
- `TRUST_PROXY`, optional and off by default, makes the server believe a reverse proxy about HTTPS and client addresses.
- Rate limits, kept in memory: 10 failed logins per email and address in 15 minutes, 10 sign-ups per address per hour. Over the limit gives 429.
- Each attempt counts from its own time, and a refused one is not counted. A login counts while its password is checked, and a success does not clear earlier failures. A sign-up counts when its input is valid, also when the email is in use (409).

### Data

- Names and titles are trimmed, and lengths count characters (code points). Ids are whole numbers.
- Names are required, up to 100 characters. Card titles are required, up to 200. Descriptions are plain text, up to 10,000. Invalid input gives 400.
- Positions are whole numbers from 0 without gaps. A position past the end means the end; a negative or fractional one gives 400. Changes to the order of one board run one at a time, each in one transaction.
- Renames and every change of order take the board lock, and look up the list again after taking it. A list or board deleted elsewhere says so, and names what was not saved.
- A browser field sets no `maxLength` for names and titles (it counts UTF-16 units). The server's 400 message enforces the limit, and the typed text stays.
- A list is dragged by its name. Delete asks with the browser's own dialog.
- A card's URL is `/boards/:boardId/cards/:cardId`. One Save button saves all changed fields, and the card stays open. Close, Escape and Back close it and ask before they discard. Back waits while a save or deletion is in flight.
- All unsaved card fields (title, description, due date) are kept for the tab, per user and card, and are there again after an expired session or a reload. A half-typed date cannot be kept.
- The board shows its members with name and email. A member other than the owner leaves from there. An assignee shows by name, with the email added when two members share the name.
- A removed user's change that waits for the board lock is refused: the member check is repeated after the lock is taken. A user who lost access is told what was not saved, without claiming that it was deleted.
- A card cannot move to another board. An assignee must be a member (400). Removing a member unassigns their cards on that board in the same transaction.
- Deletes are permanent. The last save wins. A change sends only the fields the user changed.
- Boards are listed oldest first. A new board has no lists.

### Connections

- The server starts also when the database is down, retries until it can prepare its tables, and meanwhile answers 503. A connection attempt gives up after 5 seconds, a query after 10.
- The web app gives up a request after 15 seconds. After a failed change it reloads the board, so it shows what was saved. Retrying a create that did succeed can make a duplicate; this is accepted.

### Screens

- Cards can be dragged by mouse, by touch and by keyboard. A card held at an edge scrolls at about 500 pixels a second at most.
- Unsaved description text survives an expired session: it is there again after the same user logs in.
- A card released anywhere under a list's column lands at the end of that list. Released beside the lists or under the "New list" form, it goes back.
- On every screen size the member list is at most 8.5rem high and scrolls inside its box. Long names break onto more lines, and a long user name in the header is cut with "…".
- A list name has a grip of dots in front of it.
- Look: system font, light grey page, white cards and panels, blue main buttons. The user approved colours, spacing and phone layout on a computer screen and on an emulated phone (390 px). The member box stays as it is, also with nothing that shows it scrolls.
- English. Each card has its own URL. The board reloads its data when the user returns to the tab.
- Lists scroll sideways on a phone, where press and hold starts a drag.
- A card is overdue from the day after its due date in the viewer's time zone, in every list.

### Test seams

No tests exist yet, so there is no prior art.

- **HTTP API** (Vitest, against a real PostgreSQL): rules, access, ordering, database failures.
- **Browser** (Playwright, desktop and a phone-sized touch screen): main flows, drag and drop, loading, empty and error states.

Add UI component tests only for what the browser tests cannot reach.

## Out of scope

Labels, comments, attachments, notifications, search, live updates, email verification, password reset, profile editing, account deletion, ownership transfer, undo and archive, a "done" state, hosting.

## Open questions

None.

## Slices

- [x] **1. First working board**: a user signs up, creates a board, adds two lists and a card, drags the card to the other list, and finds it there after a reload.
  - `npm install`, `npm run build` and `npm start` run the app. The server reads `DATABASE_URL` and `PORT` (3000 when not set) and prepares its own tables, also on a database that is already prepared.
  - Sign-up, login, logout, `GET /api/me`, listing, creating and reading boards, adding lists and cards (title only), and moving a card answer as the design's API table says, with errors as `{ "error": "..." }`.
  - The input, password, email, position, session and cookie rules above hold for these requests.
  - Another user gets 404 for the board, for adding to it and for moving its cards. Without a session each request except sign-up, login and logout gets 401.
  - A changing request from another origin is refused.
  - A card moves within its list and to another list by mouse and by touch, and the order is the same for a second member's view of the data and after a reload.
  - Simultaneous moves on one board leave positions without gaps or duplicates.
  - With the database down at start, dropped during a request, slow or answering with an error, the server stays up, saves nothing in part, answers with an error, and works again without a restart.
  - Each screen shows a loading state, an empty state and a failed-request state with a way to retry. Typed text survives a failed save. A failed or timed-out move reloads the board and says so.
  - An expired session sends the user to the login screen.
  - The README says how to run the app and its tests.
  - Dragging with a finger on a real phone works, and the lists still scroll (by hand). **Skipped on a real phone.** The user accepted a check on an emulated phone (390 px, touch) for now: swipe, press and hold, order after a reload, and drops on the second and third list. The steps for a real phone are in [the testing document](../../docs/testing.md).
- [x] **2. Manage boards and lists**: rename and delete a board; rename, reorder and delete lists.
  - `PATCH` and `DELETE` on boards and lists answer as the design's API table says. A name follows the rules for new names.
  - `PATCH /api/lists/:id` takes `name`, `position` or both. A position past the end means the end; a negative or fractional one gives 400. Positions stay without gaps, also with simultaneous reorders, additions and deletions.
  - Deleting a list or board deletes what is on it, in one transaction.
  - A user who is not a member gets 404. Without a session each request gets 401. Only the owner renames or deletes the board (403 for another member).
  - A list is reordered by mouse, touch and keyboard, and the order is the same after a reload. A swipe still scrolls.
  - The UI asks before it deletes, and keeps the typed name when a save fails. A failed reorder reloads the board and says so.
  - A board deleted while it is open says that it does not exist.
- [x] **3. Card details**: open a card on top of the board, edit its title, description and due date, and delete it.
  - The card has its own URL; reload and the back button work.
  - `POST /api/lists/:id/cards` takes the other fields too (slice 1 refuses them with 400), except the assignee until slice 4.
  - The board shows the due date and clearly marks an overdue card.
  - When the session expires while a description has unsaved text, the login screen shows, and after the same user logs in the text is there again, not yet saved. Another user who logs in does not see it.
  - A failed save keeps the text. Closing with unsaved text or deleting asks first. A card that no longer exists says so.
  - `PATCH` and `DELETE` on a card answer as the design's API table says, with 404 for a non-member and 401 without a session. They take the board lock and look up the card again, and deleting leaves positions without gaps.
  - By keyboard, Enter opens a card and Space picks it up to drag (today both pick it up). A click or tap opens it, and a drag does not.
- [x] **4. Members**: invite, remove and leave, with owner-only actions, and assign a card.
  - The access rules above hold, including 403 for owner-only actions by a member.
  - A card shows who has it. Removing a member unassigns their cards, under the same board lock as moves.
  - `POST /api/boards/:id/members` and `DELETE /api/boards/:id/members/:userId` answer as the design's API table says: an unknown email 404, an existing member 409, removing the owner 400, a user who is not a member of the board as the target 404. The email is matched like at login (trimmed, ignoring case).
  - `assigneeId` is accepted by `POST /api/lists/:id/cards` and `PATCH /api/cards/:id` (null clears it); a user who is not a member gives 400, also when removed at the same moment.
  - The board shows its members with name and email. An assignee is chosen in the card, is part of its unsaved draft, and a draft that names a removed member cannot break the card.
  - Tests invite through the API, in place of the direct database inserts in both `addMember` helpers and the faked `ownerId` in the browser tests.
  - The UI asks before removing or leaving. A removed user with the board open is told they have no access.
- [x] **5. Abuse limits**: rate limits on sign-up and login.
  - The limits above give 429 with a clear message, and the typed email stays.
  - The 11th login for one email and address within 15 minutes of 10 failures gets 429, also with the right password. Another email or another address is not held back, and the limit ends when the 15 minutes pass. The email is counted trimmed and ignoring case. Attempts sent at the same moment cannot pass the limit.
  - The 11th sign-up from one address within an hour gets 429, and works again after the hour.
  - With `TRUST_PROXY` off, forwarded headers do not change the counted address. With it on, a client cannot choose the counted address by sending its own header in front of the proxy's.
  - The memory used for counting does not grow without end.
  - The API and browser tests still pass, although they sign up far more than 10 users.
- [x] **6. Look and phone layout**: the app looks tidy and is pleasant to use, also on a phone.
  - The user approves colours, spacing and phone layout of each screen (log in, sign up, My boards, board, card) on the running app, on a computer and on a phone (by hand).
  - On a 390 px screen only the lists scroll sideways, and the first list is in view when a board with 10 members opens.
  - A card dropped in the empty space below a short list lands at the end of that list (today it goes back).
  - A list name looks like something that can be dragged.
  - The drag and drop check on a real phone in the testing document passes, for cards and for list names (by hand).
  - Proven: the 390 px criterion and the drop below a short list by browser tests, the grip on list names on screenshots, and the look by the user's approval (on an emulated phone, not a real one).
  - **The drag and drop check on a real phone was skipped.** The user tried it on an emulated phone with touch and accepted that for now: a swipe scrolls and moves nothing, press and hold lifts a card, the drag stops at the wanted list, and the order stays after a reload. List names were not part of that report; the browser tests drag them by touch. The steps for a real phone are in [the testing document](../../docs/testing.md).
