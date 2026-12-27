# Feature: Taskboard

Status: ready-for-agent
Category: enhancement

## Problem

A team needs one shared place to see its work and move it along. The repository has a design (`docs/design.md`) and a tech stack (ADR 0001), but no code.

## Solution

The app in `docs/design.md`: users sign up, make boards with lists and cards, invite members and drag cards, on a computer or a phone. The design holds the screens and the API contract. This outline adds what was settled after it.

## Decisions

Structure and security: `docs/architecture.md`. Terms: `GLOSSARY.md`. Stack: ADR 0001.

**Access**
- Only the owner can delete the board, invite members and remove them. Every member can rename it and change its lists and cards.
- A user who is not a member gets 404 for the board and everything on it. A member who tries an owner action gets 403.
- Members cannot leave by themselves. The owner cannot be removed, and ownership cannot be transferred.
- Open sign-up, no verification email. One user per email, ignoring case. A taken email says so.
- Passwords have at least 8 characters. No reset or change.
- Invite adds the user at once. An unknown email answers "no user with that email".

**Sessions and login**
- A session lasts 30 days or until logout. The database holds only a hash of the session token.
- Cookie: HttpOnly, SameSite=Lax, Secure when served over HTTPS. Requests with a body must be JSON.
- After 10 failed logins in 15 minutes for one email and address, login answers 429. The count is in PostgreSQL. `LOGIN_FAILURE_LIMIT` sets the number.
- `TRUST_PROXY` (off by default) takes the client address and HTTPS from a reverse proxy, trusting exactly one.
- Only a wrong email or password counts as a failed login. A right login does not reset the count, and a refused one (429) does not add to it.
- The web app names its user in an `x-user-id` header. If the cookie belongs to another user (a second tab), the request answers 401, and logout leaves that other session alone.
- A save answered 401 says it was not saved, and keeps the text. Logout asks first when something is unsaved. Another user who logs in on the same tab starts empty.
- A login has one 5 s database budget for all of its steps.
- Invite answers 404 "No user with that email.", or 409 for a current member. Removing the owner answers 409. The owner is marked "(owner)".
- A removal waits for the changes this screen had not yet saved at the click, not for later ones. A board is read in one snapshot. Typed text of a board that is gone for this user no longer triggers leave warnings.
- `GET /api/cards/:id` reads one card. A card saves with one Save button. An assignee who is not a member answers 409.
- Enter opens a card, and Space picks it up to drag it.
- Going back to another screen keeps unsaved card text and reopens the card on return, without asking. Closing, reloading and logging out ask. A date typed only in part cannot be kept when the window goes away, and the screen says so.
- Lists are reordered with "←" and "→" buttons. Boards and lists are renamed in a field with "Save name" and "Cancel".
- While a list or board is being deleted, nothing can be added to it or moved onto it. A list deletion is not sent when a card move into or out of the list fails first.
- A list or member deletion with a lost answer says it could not be confirmed. A card deletion whose card turns out to be gone shows it as deleted.

**Data**
- Deletion is permanent. Removing a member unassigns their cards on that board.
- The last save wins, field by field. A save sends only the changed fields. No live updates.
- A move or reorder is one transaction, so positions on a board stay 0, 1, 2… also when two requests arrive together.
- A card can move only within its board, and its assignee must be a member.
- IDs are UUIDs. The three create requests for boards, lists and cards take an optional `id` from the client, so that a retry after a lost answer creates nothing twice. An `id` taken elsewhere answers 409.
- Names and titles are trimmed and not empty. An email has at most 254 characters.
- A database that is down or slow gives 503, another database error 500. The server waits 5 s for the database and 10 s for a request to arrive; the web app waits 10 s for an answer.

**Screens**
- A card is overdue from the day after its due date, in the viewer's time.
- A failed move puts the card back and shows an error.
- On a phone, lists scroll sideways, and press-and-hold drags a card.
- English only, one light theme.
- The look is calm light: white, grey lists, blue for the button that saves a form, other buttons white.
- At 600 px and below, a list takes 85% of the width, the next one shows, and a swipe snaps to a list. "Add list" follows the lists and the members come last, also in reading and tab order. A wider window keeps the members on top.
- The list buttons stay visible, not in a menu.
- A card is picked up after 250 ms of holding with at most 5 px of movement. Lists do not snap while a card is dragged.
- A card held at the edge scrolls the lists at about one list a second, so that the user can stop at a list.

**Seams**
- HTTP API: Vitest against a real PostgreSQL (ADR 0001). Access, ordering, database failures.
- Browser against the running server: Playwright, a new test type. Catches drag and drop, screen states, phone width and an unreachable server.
- The repository has no code, so there is no prior art for either.

## Out of scope

Labels, comments, attachments, notifications, search, live updates, password reset, email sending, leaving a board, transferring ownership, undo and archive, dark theme, other languages, choice of hosting.

## Slices

- [x] **1. First board**: a user signs up, creates a board, adds a list and cards, drags them, reloads and finds the same order.
  - `npm install`, `npm run build`, `npm start` run it. The server reads `DATABASE_URL` and `PORT` (3000 when not set) and makes its own tables, also on a second start.
  - Sign-up follows the decisions above and logs the user in. `GET /api/me` answers the user or 401.
  - My boards lists the user's boards. A board shows lists side by side, and a card is added with a title and placed last.
  - A card can be dragged within its list and to another list, also an empty one. The order is the same after a reload.
  - Moves sent at the same time leave positions without gaps or repeats.
  - Another user gets 404 on every request for the board, its lists and its cards. No session gets 401.
  - If PostgreSQL is down at start, the server stays up, answers 503, and prepares its tables once the database is back.
  - If PostgreSQL drops during a request, is slow (more than 5 seconds) or answers an error, the request gets an error with `{ "error": ... }`, nothing is half written, the server keeps running and recovers by itself.
  - Each screen shows a loading state, an empty state and a failed state. A failed or unanswered request (timeout) says so, and typed text stays.
  - A failed move puts the card back and shows an error.
- [x] **2. Log in and out**: a user logs out and logs in again.
  - Wrong email and wrong password give the same 401.
  - A person without a session can switch between log in and sign up. Email case is ignored at login, and a right login answers 200 with the user.
  - Logout ends the session on the server. The next user in the same tab sees none of the previous user's boards or typed text.
  - The 10th failed login in 15 minutes for one email and address is still answered 401, the next one 429, also with the right password. `LOGIN_FAILURE_LIMIT` changes the number, and the count survives a restart. The screen says to try again later.
  - With `TRUST_PROXY` on, the address and HTTPS come from the proxy headers, and the cookie is Secure. With it off, the headers are ignored.
  - When a session ends while a screen is open, the screen asks for login and keeps unsaved text. After the same user logs in, the text is there. Another user does not see it.
  - The login screen has a loading and a failed state, and typed text stays.
- [x] **3. Members**: the owner invites a user by email and removes them again.
  - The board shows its members by name. Only the owner sees how to invite and remove.
  - Inviting by email, ignoring case, answers 201 with the user. The invited user sees the board on My boards. An unknown email answers "no user with that email", and the typed email stays.
  - Inviting a current member (also the owner) answers 409, says so and adds nothing, also when two invites arrive together.
  - A member can add lists and cards and move cards, and gets 403 on invite and remove. A user who is not a member gets 404 on both.
  - A removed member gets 404 for the board and everything on it, also for a change sent while the removal happens. An open tab of theirs says the board is not found on its next request.
  - Removal asks for confirmation. The owner cannot be removed. Removing a user who is not a member answers 404.
  - A retried invite or removal after a lost answer does no harm, and the screen shows what the server holds.
- [x] **4. Card window**: a user opens a card on top of the board, edits every field and deletes it.
  - A card opens on top of the board and shows title, description, due date and assignee. It closes without losing what is saved.
  - Each field saves through `PATCH /api/cards/:id`, which changes only the fields sent. The board shows title, due date and assignee name. All of it is there after a reload.
  - A title is trimmed and not empty. A due date is a real date or empty. A description may be empty. `POST` of a card accepts the same optional fields.
  - A card due yesterday, in the viewer's time, is clearly marked. A card due today is not.
  - A non-member cannot be assigned, also when their removal happens at the same time. Removing a member unassigns their cards.
  - A non-member gets 404 on read, change and delete of a card. No session gets 401.
  - A failed or unanswered save keeps the text and says so. Closing, reloading or logging out with unsaved text asks first. A card deleted or moved elsewhere in the meantime is handled with a message.
  - Delete asks first, waits for saves and moves not yet done, and leaves positions without gaps. A repeated delete does no harm.
- [x] **5. Manage boards and lists**: rename and delete boards; rename, reorder and delete lists.
  - Every member can rename the board and add, rename, reorder and delete its lists. A non-member gets 404, no session 401.
  - Only the owner can delete a board: 403 for other members, and they see no control for it.
  - A name is trimmed and not empty. A failed or unanswered rename keeps the typed name and says so.
  - `PATCH /api/lists/:id` takes `name`, `position` or both. A position past the end means last. Positions stay 0, 1, 2… also when reorders, additions and deletions arrive together.
  - List order is the same after a reload. A failed reorder puts the list back and shows an error.
  - Deleting a board or list asks first, waits for saves and moves not yet done, and removes what is on it. A repeated delete does no harm. A delete without an answer says it could not be confirmed, also for removing a member.
  - A card moved out of a list before its deletion was asked for stays.
  - Deleting a list with an open or unsaved card on it says so. Text that can no longer be reached does not keep warning.
  - After a board is deleted, its owner lands on My boards without it, and another member's open tab says the board is not found.
- [x] **6. Phone and look**: the app is tidy, pleasant and usable on a phone.
  - Before the build, the user settles the look and the phone layout. Settled, see Decisions.
  - At 375 px wide, every action works and lists scroll sideways: sign up, log in and out, boards, lists and their arrows, rename, delete, members, cards and the card window.
  - A long word never widens the page, at 375 and 1280 px. The existing browser tests stay green.
  - Press-and-hold drags a card, and a swipe scrolls. Today only mouse and keyboard can drag.
  - On a real phone, press-and-hold and swipe feel right. (by hand) **No real phone was tried.** The user checked on an emulated phone (390 px, touch) and accepted that in its place.
  - The user approves the look and the phone layout. (by hand) Approved, on the computer and on the phone layout.
