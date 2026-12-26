# Story: Taskboard

Status: ready-for-agent
Category: enhancement

## Story

Taskboard is for a team that keeps its work on shared boards. People sign up, create boards, invite each other, and drag cards between lists as the work moves on. Everyone on a board sees the same cards in the same order, so the team knows who has what and what is overdue.

## Functional Requirements

[docs/design.md](../../docs/design.md) describes the features, screens and API. The rules below add to it.

### Accounts and login

- People sign up with name, email and password, log in, and log out.
- Sign-up is open to anyone who can reach the server. No email is sent or verified.
- Emails are compared without regard to upper and lower case.
- Signing up with a registered email is refused.
- A wrong password and an unknown email give the same login error.
- After 10 failed logins for an email within 15 minutes, further logins for it are refused until the failures are older than that, even with the right password.
- A login lasts 30 days from when it was made, or until logout.
- When a login has ended, the next action shows the login screen.

### Boards and members

- A new board's creator is its owner and a member.
- Only the owner can delete the board, invite people and remove other members.
- Every member can do everything else, including renaming the board and deleting lists and cards.
- A member can leave a board. The owner cannot leave or be removed.
- To someone who is not a member, a board and everything on it answers "not found".
- Inviting an email with no account shows an error that says so.
- Inviting someone who is already a member is refused.
- A member who leaves or is removed is unassigned from all cards on that board.

### Lists and cards

- A new list or card is placed last.
- The order of lists and cards is the same for everyone and survives a reload.
- Positions stay unbroken, counting from 0, even when two people move things at the same time.
- A move to a position past the end puts the item last.
- A card can only move to a list on its own board.
- A card can only be assigned to a member of its board.
- When two people change the same field, the later save wins without a warning.
- A save sends only the fields that were changed, so edits to different fields both survive.
- Deleting a board, list or card asks for confirmation and cannot be undone.
- Deleting a list deletes its cards.

### Text limits

- User, board and list names have 1 to 100 characters.
- Card titles have 1 to 200 characters.
- Card descriptions have up to 10,000 characters.
- Passwords have 8 to 200 characters.
- Emails have up to 254 characters.
- Spaces at the start and end of names, titles and emails are removed before these checks.

### Screens

- A card shows its title, its due date and its assigned member.
- A due date is marked as passed from the day after it, by the viewer's own calendar.
- A screen that is loading says so.
- With no boards, lists or cards, the screen shows how to add the first one.
- A failed request shows a message, and what the user typed stays in the form.
- A screen that fails to load offers to try again.
- A move shows at once. If it fails, the item goes back and a message says why.
- Acting on something another person has deleted shows a message and reloads the board.
- A user removed from an open board is sent to My boards, with a message, on their next action.
- A card is edited with a Save button. Closing it with unsaved changes asks first.
- On a phone, the board scrolls sideways, and pressing and holding starts a drag, so swiping still scrolls.
- Every action works with the keyboard, including moving cards and lists.
- An open card or dialog takes the focus, closes with Escape, and returns the focus.

### What to build first

Sign up, create a board, add a list and a card, and find them there after a reload.

### Not in this version

Labels, comments, attachments, notifications, search, live updates, password reset or change, account editing or deletion, ownership transfer, email sending, and undo.

## Technical Requirements

The stack and its reasons are in [ADR 0001](../../docs/adr/0001-tech-stack.md). The API and data shapes are in [docs/design.md](../../docs/design.md).

### Running and testing

- `npm install`, `npm run build` and `npm start` run the app.
- The server reads `DATABASE_URL`, `PORT` (default 3000) and `LOGIN_MAX_FAILURES` (default 10).
- `npm test` runs the Vitest and Playwright tests against the database in `TEST_DATABASE_URL`, never the one in `DATABASE_URL`.
- The README explains how to set up, start and test the app.

### Login and security

- The session cookie is `HttpOnly` and `SameSite=Lax`, and `Secure` when the request came over HTTPS.
- The database holds a hash of each session token, not the token.
- Requests that change data accept only JSON bodies or no body.

### API

- Status codes: 400 invalid input, 401 not logged in or wrong login, 403 owner-only action, 404 not found or not a member, 409 duplicate, 429 too many logins, 503 database unavailable.

### Database failures

- If `DATABASE_URL` is missing or the database is unreachable at start, the server prints why and exits with a non-zero code.
- If the database is lost while running, requests fail with 503 within 10 seconds.
- The server recovers when the database returns, without a restart.
- A change that fails halfway leaves nothing half done.
