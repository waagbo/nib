# Feature: Taskboard

Status: ready-for-agent
Category: enhancement

## Problem

A team must see which work is to do, which work is in progress and which work is done. Each person must see the same order.

## Solution

A team keeps its work on shared Boards. A Board has Lists side by side, and a List has Cards. Members drag Cards as the work moves. The full design is in `docs/design.md`, which also gives the screens and the API.

## Decisions

The planned structure and its security are in `docs/architecture.md`. ADR-0001 gives the tech stack.

### Modules

- **Web app**: the screens and drag and drop.
- **Accounts**: sign-up, login, logout and sessions.
- **Boards**: Boards, Members, Lists, Cards, the access check and the order.

### Access

- Only the Owner can rename or delete the Board, and invite or remove people.
- All Members can change Lists and Cards.
- A Member can leave a Board. The Owner cannot leave, and the ownership cannot move.
- If a User is not a Member, the server answers 404 for the Board, its Lists and its Cards.
- If a Member who is not the Owner tries an Owner action, the server answers 403.
- A Card cannot move to a different Board. An Assignee must be a Member of the Board.

### Accounts and sessions

- Sign-up is open. There is no email verification and no CAPTCHA.
- A password has a minimum of 8 characters. The server stores a salted `scrypt` hash.
- Email addresses ignore letter case.
- The server permits 10 failed logins in 15 minutes for each email and address. It counts them in memory.
- A session stops at logout, or 30 days after login. The database stores a hash of the session identifier.
- The cookie is `HttpOnly` and `SameSite=Lax`. It is also `Secure` when the request uses HTTPS.

### Behavior

- An invitation for an email that no User has fails with "no user with this email". There are no pending invitations.
- When a Member leaves or is removed, their Cards stay and have no Assignee.
- The last write wins, and there is no conflict warning. A Card edit sends only the changed fields.
- After a move, the web app loads the Board again.
- A position after the end puts the item last.
- The server keeps the order consistent when two moves arrive at the same time.
- A due date has no time. It is passed from the next day, by the date on the device of the viewer. This applies also to Cards in a "Done" List.
- The deletion of a Board is permanent, and the screen asks for confirmation first.

### Seams for the tests

- **HTTP API**, API test (Vitest with a real PostgreSQL database). Example: a User who is not a Member requests a Board and gets 404. Most tests go here.
- **Browser**, browser test (Playwright). Example: a User drags a Card to a different List, reloads, and sees it there. Use it only for behavior that the API tests cannot find.

## Out of scope

- Labels, comments, attachments, notifications, search and live updates.
- Password reset, password change, profile edit and account deletion.
- A hosting provider. The limit for failed logins behind a proxy is a task for the hosting work.

## Open questions

- What is the best Board layout on a phone? Start with Lists that scroll sideways and a long press to drag. Slice 5 answers this.
- How does the database store positions? Slice 1 answers this.
- What are the maximum lengths of names, titles and descriptions? Slice 1 answers this for names and titles, and slice 2 for descriptions.
- What is the visual style? Slice 1 starts it, and slice 5 completes it.

## Slices

- [ ] **1. First board**: a User signs up, creates a Board, adds Lists and Cards, and drags a Card. The order stays.
  - `npm install`, `npm run build` and `npm start` run the app. The server reads `DATABASE_URL` and `PORT` (default 3000), and prepares its tables.
  - A User can sign up, log in and log out. After logout, the old session cookie gets 401.
  - After 10 failed logins in 15 minutes for one email and address, the server refuses the next login.
  - A User can create a Board, see it on "My boards" and open it.
  - A Member can add a List, and can add a Card with a title. Each new item goes last.
  - A Member can drag a Card within its List and to a different List. After a reload, the order is the same.
  - Two moves at the same time leave each position unique, with no gaps.
  - A User who is not a Member gets 404 for the Board, its Lists and its Cards.
  - A request without a session gets 401.
- [ ] **2. Card details**: a Member opens a Card, edits it and deletes it.
  - A Member can change the title, the description and the due date. The server changes only the fields that the request contains.
  - The Board shows the due date, and clearly marks a passed date. A due date of today is not passed.
  - A Member can delete a Card, and the other Cards in the List close the gap.
- [ ] **3. Members**: the Owner invites and removes people, and Members get Cards.
  - The Owner can invite a User by email, and can remove a Member. A Member who is not the Owner gets 403.
  - A Member can leave. The Owner cannot leave.
  - A Member can set the Assignee of a Card, and the Board shows who has it.
  - When a Member leaves or is removed, their Cards have no Assignee.
- [ ] **4. Manage Boards and Lists**: rename and delete Boards, and rename, reorder and delete Lists.
  - Only the Owner can rename or delete a Board, and the deletion asks for confirmation.
  - Each Member can rename, reorder and delete Lists. The deletion of a List also deletes its Cards.
- [ ] **5. Phone and finish**: the app is tidy, and it operates well on a phone.
  - At a phone width, a User can read the Board and drag a Card.
  - The README tells how to run the app.
  - Drag and drop operates correctly on a real phone (by hand).
