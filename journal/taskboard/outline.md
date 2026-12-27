# Feature: Taskboard

Status: ready-for-agent
Category: enhancement

## Problem

A team needs one shared place for its work, where everyone sees what is to do, being done and done, and who has it.

## Solution

The app in `docs/design.md`: boards with lists and cards, which members drag from list to list. The design doc fixes the screens, the API and the data shapes. This outline adds what it left open.

## Decisions

The tech stack is in ADR 0001. The planned structure and security are in `docs/architecture.md`. Terms are in `GLOSSARY.md`.

### Access

- Anyone who can reach the server can sign up. No email verification and no password reset.
- Passwords have at least 8 characters. Emails are compared without regard to case.
- Members do everything with lists and cards. Only the owner renames or deletes the board, and invites or removes members.
- A non-member gets 404 for a board and everything on it. A member who tries an owner-only action gets 403.
- Inviting adds the user at once. An unknown email gives "no account".
- Only the owner removes members. The owner cannot be removed, and ownership cannot be transferred.
- A removed member's cards on that board become unassigned.
- A card moves only between lists of its own board, and its assignee is a member of that board.

### Login

- A session ends on logout or after 30 days without use.
- The cookie is HttpOnly and SameSite, and Secure when the request arrives over HTTPS.
- 10 wrong passwords for one email from one network address within 15 minutes pause login for that pair. The number is an optional setting. The count is held in memory. A successful login does not reset it.
- An optional `TRUST_PROXY` setting makes the server take the visitor's address from the proxy. It is off by default.

### Data and behaviour

- Deletion is permanent, after a confirmation.
- Simultaneous edits: the last save of a field wins. The browser sends only the fields the user changed.
- Others' changes appear on reload, after the user's own changes, and on return to the tab.
- A card is overdue from the day after its due date, in the viewer's time zone.
- Order stays correct when two members move things at the same time.
- When the server or the browser cannot know whether a change was saved, the message says it may have been saved and the screen reloads. A retry can then add a thing twice.
- A session that ends by itself keeps typed text for when the same user logs in again. A logout clears it. Other open tabs learn of a login or logout at once.
- A failed move also drops the moves of that board still waiting behind it, and says which.
- A delete is not carried out when a save inside what it would remove fails or is unconfirmed, and the screen says why.
- English and a light theme only.
- The look is the plain light style, tidied: no component library.
- The member panel folds behind a "Members" button in a window up to 640px wide, or up to 480px high on a touch screen. It opens when an invite email waits in it or an invite fails.
- A card shows a long assignee cut short with "…". The card window shows it in full.
- The user accepts the look, the 250 ms press, the list width, the ⠿ bar and the ✎ button, after a check on an emulated phone (390px, touch). No real phone was tried, because that was not possible.
- A drag held at the screen edge scrolls at about 400px in a second at most, so that it can be stopped at the next list.
- The grey text in an empty field is short enough to show whole: "New card" and "New list". Screen readers still get the full label.

### Seams and test types

- The HTTP API, tested with Vitest against a real PostgreSQL database: rules, access, order, errors.
- The browser, tested with Playwright, including a phone-sized screen: screens and dragging.

The tests of slice 1 in `test/api/` and `test/browser/` are the prior art.

## Out of scope

Labels, comments, attachments, notifications, search, live updates, leaving a board, transferring ownership, undo or archive, deleting an account, and deployment to a host.

## Open questions

None.

## Slices

- [x] **1. First path**: a user signs up, creates a board, adds lists and a card, drags it to another list, and finds it there after a reload.
  - `npm install`, `npm run build` and `npm start` run the app with `DATABASE_URL` and `PORT` (3000 when not set). The server prepares its tables at start, and a second start changes nothing.
  - Sign-up logs the user in. A used email, a missing field or a password under 8 characters gives a fitting status code and `{ "error": ... }`, and the screen shows it.
  - My boards lists only the user's boards, and creates one. A board shows its lists side by side, with their cards.
  - A card can be moved within its list and to another list. The order is the same for every member and survives a reload.
  - Without a session every board, list and card request gives 401. A non-member gets 404 for each.
  - Two moves at the same time leave positions counting from 0 with no gap or duplicate.
  - If PostgreSQL is down at start, the server still starts, answers 503, and prepares its tables and works once the database is reachable.
  - If the database drops during a request, or does not answer within a time limit, the request gives 503, nothing is half-written, and later requests work without a restart.
  - Each screen shows a loading state, an empty state and, on a failed request, an error with a way to try again. Typed text survives the failure.
  - A failed move puts the card back and says so.
- [x] **2. Login**: a user logs out and back in.
  - Login and sign-up screens link to each other.
  - Logout ends the session on the server, and clears typed text and waiting moves held in the browser. It asks first when there are any.
  - A session unused for 30 days no longer works, and one in use does not end: both the server's record and the cookie are renewed by use.
  - A wrong email and a wrong password give the same message.
  - After 10 wrong passwords within 15 minutes, login for that email and address gives 429 and the screen says to wait. The number can be set.
  - With `TRUST_PROXY` on, the pause counts the visitor's address, not the proxy's.
  - A session that ends while the app is open leads to the login screen, on any request. Today it shows "Not logged in" with a retry.
- [x] **3. Boards and lists**: a user renames and deletes a board, and renames, reorders (by dragging) and deletes lists.
  - `PATCH` and `DELETE` on a board answer 403 to a member and 404 to a non-member, and the screen offers them to the owner only.
  - `PATCH /api/lists/:id` takes `name` and `position`. Lists stay counting from 0 with no gap or duplicate, also when two members reorder, add or delete at the same time.
  - Lists are reordered by dragging, with mouse, touch and keyboard, and cards still drag as before.
  - Deleting a board or list asks first, waits for saves still in progress (also moves waiting behind them), and removes what is on it. A card moved out of the list before the delete is not taken along.
  - Text typed for a list or board that is gone does not block logout or closing the page.
  - A board or list deleted by someone else gives a message on the next action, not a broken screen.
  - A failed rename keeps the typed text; a failed reorder restores the old order and says so; an unconfirmed one says it may have been saved.
- [x] **4. Cards**: a user opens a card on top of the board, edits every field except the assignee, and deletes it.
  - A click or tap opens a card without breaking dragging. By keyboard, Enter picks up a card today, so opening needs its own key or control.
  - The card window has a Save button, and sends only the fields the user changed. Closing it with unsaved changes asks first, as do logout and closing the page. A failed save keeps the text; an unconfirmed one says it may have been saved.
  - `PATCH /api/cards/:id` refuses an empty title and a `dueDate` that is not a real date. Access is checked before the body, as for the other routes.
  - A card shows its title and due date, and one is overdue from the day after that date in the viewer's time zone, clearly marked.
  - Deleting a card asks first, waits for saves and moves of that card still in progress, is not carried out when one of them fails, and leaves positions without a gap.
  - A card or its list deleted by someone else gives a message, not a broken window, and the typed text can still be copied.
- [x] **5. Members**: the owner invites and removes members, and cards can be assigned.
  - The board shows its members to every member. Only the owner is offered invite and remove.
  - `POST` and `DELETE` for members follow the Access decisions: 403 for a member, 404 for a non-member, "no account" for an unknown email (compared without regard to case), and the owner cannot be removed. Inviting someone who is already a member changes nothing and says so. Access is checked before the body.
  - Removal asks first, waits for saves still in progress that assign that member, is not carried out when one of them fails, and unassigns that member's cards on this board only.
  - The removed user can no longer see the board: an open screen of theirs says so on the next action or reload, and what they typed can still be copied.
  - A card is assigned in the card window, with the Save button like every other field. `assigneeId` must be a member, also when the removal happens at the same time.
  - A card shows who has it. A member removed while a card window is open is no longer offered, and a save that names them says why it failed.
- [x] **6. Phone and look**: the app looks tidy and works on a phone.
  - On a phone-sized screen, lists swipe sideways, and press-and-hold drags a card or a list without blocking scrolling.
  - Every screen and action works at that size, and no page or card window is wider than the window.
  - The member panel leaves the lists in view on a phone. Today it pushes them far down, and long names and emails make it and the cards very tall.
  - The user settles the visual style and the drag feel (by hand). Accepted on an emulated phone, with the two faults found there fixed. No real phone was tried.
- [x] **7. Container image**: the app runs as one container.
  - The image starts with `DATABASE_URL` and `PORT`, and takes the optional `LOGIN_ATTEMPTS` and `TRUST_PROXY`. The README says how to build and run it.
