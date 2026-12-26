# Feature: Taskboard

Status: done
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
- An email has a maximum of 254 characters. A second sign-up with the same email gets 409.
- Email addresses ignore letter case.
- The server permits 10 failed logins in 15 minutes for each email and address. It counts them in memory.
- The server refuses the next login with 429. It counts an attempt before it examines the password.
- A request without a session gets 401, also for logout and for an incorrect body.
- A session stops at logout, or 30 days after login. The database stores a hash of the session identifier.
- The cookie is `HttpOnly` and `SameSite=Lax`. It is also `Secure` when the request uses HTTPS.

### Behavior

- An invitation for an email that no User has fails with "no user with this email". There are no pending invitations.
- When a Member leaves or is removed, their Cards stay and have no Assignee.
- The last write wins, and there is no conflict warning. A Card edit sends only the changed fields.
- After a move, the web app loads the Board again.
- A position after the end puts the item last.
- The server keeps the order consistent when two moves arrive at the same time.
- Each List and each Card has a whole number as its position, from 0 with no gaps.
- Each change of the order locks the row of the Board in one transaction. The database refuses a double position.
- Only an Owner learns if an email has a User: a Member who is not the Owner gets 403 for each invitation.
- "Remove" and "Leave board" ask for confirmation first.
- Where two Members have the same name, the screen also shows the email.
- A User moves a List with the buttons "←" and "→". Lists do not move by drag and drop.
- Before it asks about a List deletion, the screen waits for its own moves and reads the List again. An empty List has no confirmation.
- A Card that a different Member adds while the screen asks is deleted with the List.
- A name of a User, a Board or a List has a maximum of 100 characters. A Card title has a maximum of 200.
- The server removes spaces around names and titles. A blank name or title gets 400.
- A description has a maximum of 10,000 characters. The server counts Unicode characters, and keeps spaces and line breaks.
- The deletion of a Card is permanent, and the screen asks for confirmation first.
- Cancel and Escape close a Card and discard the text that the User did not save.
- A due date has no time. It is passed from the next day, by the date on the device of the viewer. This applies also to Cards in a "Done" List.
- The deletion of a Board is permanent, and the screen asks for confirmation first.
- On a phone, the Lists scroll sideways, and a long press of 250 ms starts a drag.
- The visual style is a light gray page, white Cards, a blue accent and the system font.
- On a screen of 600 pixels or less, the list of Members has a limited height and scrolls.

### Seams for the tests

- **HTTP API**, API test (Vitest with a real PostgreSQL database). Example: a User who is not a Member requests a Board and gets 404. Most tests go here.
- **Browser**, browser test (Playwright). Example: a User drags a Card to a different List, reloads, and sees it there. Use it only for behavior that the API tests cannot find.

## Out of scope

- Labels, comments, attachments, notifications, search and live updates.
- Password reset, password change, profile edit and account deletion.
- A hosting provider. The limit for failed logins behind a proxy is a task for the hosting work.

## Slices

- [x] **1. First board**: a User signs up, creates a Board, adds Lists and Cards, and drags a Card. The order stays.
  - `npm install`, `npm run build` and `npm start` run the app. The server reads `DATABASE_URL` and `PORT` (default 3000), and prepares its tables.
  - A User can sign up, log in and log out. After logout, the old session cookie gets 401.
  - After 10 failed logins in 15 minutes for one email and address, the server refuses the next login.
  - A User can create a Board, see it on "My boards" and open it.
  - A Member can add a List, and can add a Card with a title. Each new item goes last.
  - A Member can drag a Card within its List and to a different List. After a reload, the order is the same.
  - Two moves at the same time leave each position unique, with no gaps.
  - A User who is not a Member gets 404 for the Board, its Lists and its Cards.
  - A request without a session gets 401.
- [x] **2. Card details**: a Member opens a Card, edits it and deletes it.
  - A click or the Enter key opens a Card on top of the Board. The Space key starts a keyboard drag. At this time, the two keys start a drag.
  - A drag does not open the Card.
  - A Member can change the title, the description and the due date. The server changes only the fields that the request contains.
  - `POST /api/lists/:id/cards` also accepts `description` and `dueDate`.
  - A title obeys the same limits as at creation. A description has a maximum length, and one more character gets 400.
  - A due date is a real date as `YYYY-MM-DD`, or null. A different value gets 400.
  - The Board shows the due date, and clearly marks a passed date. A due date of today is not passed.
  - A Member can delete a Card, and the other Cards in the List close the gap. The gap closes also during moves at the same time.
  - A User who is not a Member gets 404 when they change or delete a Card. A request without a session gets 401.
- [x] **3. Members**: the Owner invites and removes people, and Members get Cards.
  - The Owner can invite a User by email, without regard to letter case. The answer is 201 with the User.
  - An email that no User has gets 404 with "no user with this email". A second invitation of a Member gets 409.
  - The Owner can remove a Member. A Member who is not the Owner gets 403 for an invitation or a removal of a different Member.
  - A Member can leave, and then sees "My boards". The Owner cannot leave: the server answers 400.
  - The removal of a User who is not a Member gets 404.
  - A User who is not a Member gets 404 for these requests. A request without a session gets 401.
  - The Board screen shows the Members. Only the Owner sees the controls to invite and remove.
  - A Member can set and clear the Assignee in the open Card. The Board shows the name of the Assignee.
  - `POST /api/lists/:id/cards` and `PATCH /api/cards/:id` accept `assigneeId`. A User who is not a Member gets 400.
  - When a Member leaves or is removed, their Cards on this Board have no Assignee. This is also true during a change at the same time.
- [x] **4. Manage Boards and Lists**: rename and delete Boards, and rename, reorder and delete Lists.
  - The Owner can rename a Board. A Member who is not the Owner gets 403.
  - The Owner can delete a Board after a confirmation on the screen. Its Lists, Cards and Members go with it. Then the Owner sees "My boards".
  - A Member who is not the Owner gets 403 for the deletion, and sees no controls to rename or delete.
  - Each Member can rename a List, move it left and right, and delete it. The deletion of a List also deletes its Cards.
  - The screen asks for confirmation before it deletes a List that has Cards.
  - `PATCH /api/lists/:id` accepts `name`, `position` or both. A position after the end puts the List last.
  - A move or a deletion of a List leaves the positions of the Lists with no gaps, also during changes at the same time.
  - A new Card or a moved Card for a List that was deleted at the same time gets 404, not 500.
  - A new name obeys the same limits as at creation.
  - A User who is not a Member gets 404 for these requests. A request without a session gets 401.
- [x] **5. Phone and finish**: the app is tidy, and it operates well on a phone.
  - At a width of 375 pixels, no screen scrolls sideways, but the Lists of a Board do.
  - At that width, a User can read the Board, and drag a Card with a long press. A swipe scrolls and does not drag.
  - At that width, a tap opens a Card, and the open Card fits on the screen.
  - Each button and field is a minimum of 44 pixels high on a touch screen. The small List controls are the first to examine.
  - The Board name and the Members do not push the Lists off the first screen.
  - After "←" or "→", the keyboard focus stays on the controls of that List.
  - The screen asks for confirmation before it deletes a Card, removes a Member or leaves a Board. "Cancel" changes nothing.
  - The README tells how to run the app.
  - Drag and drop operates correctly on a real phone (by hand). **Skipped:** see Comments.

## Comments

- Slice 5: nobody did the check on a real phone. The browser tests with touch emulation passed. The user accepted this for now.
