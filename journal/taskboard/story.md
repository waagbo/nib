# Story: Taskboard

Status: ready-for-agent
Category: enhancement

## Story

A team keeps its work on shared boards. Each board has lists side by side, and each list has cards that members drag along as the work moves on. Everyone on the board sees the same cards in the same order, on a computer or a phone.

## Functional Requirements

[docs/design.md](../../docs/design.md) sets what people can do, the screens, the API and what is left out. The rules below add to it.

### Accounts and login

- Anyone who can reach the app can sign up.
- A name has 1 to 100 characters.
- An email has at most 254 characters and must look like an email address.
- Emails are compared without regard to case or surrounding spaces.
- Signing up with an email that is already used fails with 409.
- A password has 8 to 200 characters.
- A wrong email and a wrong password give the same error message.
- A login lasts 30 days.
- Logging out ends that login on the server.
- After 10 failed logins for one email within 15 minutes, further tries for it get 429 until the 15 minutes have passed.
- The number 10 is a setting, `LOGIN_ATTEMPT_LIMIT`.

### Boards and members

- A request without a login gets 401, except signup and login.
- Anyone who isn't a member gets 404 for a board and everything on it.
- Only the owner can delete the board, invite members and remove others. A member who tries gets 403.
- Every member can rename the board and work with its lists and cards.
- A member can leave a board.
- The owner cannot leave or be removed.
- Inviting an email that has no account fails with a message saying so.
- Inviting someone who is already a member fails with 409.
- Cards assigned to a removed or departed member become unassigned.

### Lists and cards

- Board and list names have 1 to 100 characters.
- Card titles have 1 to 200 characters.
- Card descriptions have at most 10,000 characters.
- There is no limit on the number of boards, lists, cards or members.
- A position past the end puts the item last.
- A card can only move to a list on the same board.
- A due date is marked passed from the day after it, in the viewer's local time.

### Changes that meet

- Saving a card sends only the changed fields.
- When two members save the same field, the later save wins.
- Saving a card that someone else deleted says it was deleted, and keeps the typed text on screen.
- Acting on a board you were removed from returns you to My boards with a message.
- Others' changes appear when you reload or make a change yourself.

### Connections

- If the database can't be reached at start, the server exits with a clear message.
- If the database is lost while running, requests get 503, and the app recovers without a restart.
- A database call or browser request with no answer fails after 10 seconds.

### Screens

- The app is in English.
- A screen shows that it is loading until its data arrives.
- My boards with no boards, and a board with no lists, say what to do next.
- A failed request shows an error and keeps what was typed.
- A failed drag puts the card back.
- A card is saved with a Save button.
- Closing a card with unsaved changes asks first.
- Deleting a board, list or card asks first.
- On a phone, you swipe sideways between lists, and press and hold a card to drag it.
- Cards can be opened and moved with the keyboard, and Esc closes a card.

### What to build first

Sign up, create a board, add a list and a card, drag the card to a second list, and find it there after a reload.

### Not in this version

- What the design lists: labels, comments, attachments, notifications, search and live updates.
- Password reset, editing your account and deleting your account.
- Transferring ownership of a board.

## Technical Requirements

[docs/adr/0001-tech-stack.md](../../docs/adr/0001-tech-stack.md) sets the stack, and [docs/design.md](../../docs/design.md) sets the run commands and the API.

### Testing

- `npm test` runs the Vitest tests, and `npm run test:e2e` runs the Playwright tests.
- Tests create and drop their own database on the PostgreSQL server in `DATABASE_URL`, leaving its data alone.
- Playwright tests cover a desktop and a phone-sized screen.

### Build environment

- PostgreSQL 16 is installed but stopped: `pg_ctlcluster 16 main start` starts it.
- Chromium is installed in `/opt/pw-browsers`, so Playwright must use a matching version or point to it.
