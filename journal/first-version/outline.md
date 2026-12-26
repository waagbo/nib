# Feature: First version

Status: done
Category: enhancement

## Problem

A team wants to keep its work in one shared place. All members must see the same cards in the same order, and see who does what.

## Solution

A web app with boards, lists and cards, as [the basic design](../../docs/design.md) describes it. A person signs up, creates a board and invites members. Members add cards and drag them from list to list.

## Decisions

The basic design gives the screens and the API. [ADR 0001](../../docs/adr/0001-tech-stack.md) gives the technology. [The architecture](../../docs/architecture.md) gives the parts and the security. The decisions below add to these documents.

### Access

- Each member can change lists and cards.
- Only the owner can rename or delete the board, and invite or remove members. Other members get 403.
- A person who is not a member gets 404 for the board and everything on it.
- A member who is not the owner can leave the board. The owner cannot leave, and nobody can remove the owner.
- When a member leaves or the owner removes them, their cards stay without an assigned member. A new invitation does not bring back the assignments.

### Accounts and sessions

- Sign-up is open, and the server does not verify email addresses.
- We accept this risk: a stranger who registers an address first gets the invitations for it.
- The server compares email addresses without regard to upper or lower case.
- A sign-up with a registered email fails. An invitation for an existing member also fails.
- An invitation for an unknown email gives 404 with the error "no user with that email".
- A password has 8 to 128 characters, with no rules about character types.
- After 10 failed logins in 15 minutes for one email from one client address, the server refuses more attempts for a time.
- A session stops after 30 days without use, or at logout. A logout ends only the session on that device.
- The database keeps only a hash of each session token.
- The cookie is `HttpOnly` and `SameSite=Lax`. The API accepts only JSON bodies.
- A proxy or the hosting platform supplies HTTPS. The server speaks HTTP.
- A new optional variable, `TRUST_PROXY`, makes the server read the client address and the HTTPS state from the proxy. This adds to the basic design.
- The cookie is `Secure` when the request came over HTTPS.

- `TRUST_PROXY` is a list of proxy addresses, CIDR ranges or the names `loopback`, `linklocal` and `uniquelocal`. Other values stop the start.
- An invitation for an existing member gives 409. A person who is not a member as assigned member gives 400.
- Each change of a board locks the board, and then examines the membership again.
- The limit for login attempts and the 30 days include the exact boundary. A successful login does not reset the count.
- An attempt that is in progress counts as a failure, so that a burst cannot pass the limit.

### Behavior

- A new board has no lists.
- The browser sends only the changed fields of a card. For the same field, the last save wins.
- A move puts the card at the requested position, or last if the list is now shorter. The browser then loads the board again.
- A due date has passed when it is before today on the device of the viewer. This also applies to a card in a list with the name "Done".
- Deletion is permanent. The browser asks for confirmation before it deletes a board, a list or a card.
- Names, titles and descriptions have length limits. Names and titles cannot be empty.

### Order of lists and cards

- A list and a card have a whole-number `position` that counts from 0 with no gaps.
- The database keeps each position unique in its board or list, and checks this at the end of a transaction.
- Each change of position locks the board, and then gives new numbers in the affected lists.

### Length limits

A user name, board name or list name has a maximum of 100 characters. A card title has 200, a description 10,000, and an email address 254.

### Screen actions

- A member reorders lists with a left button and a right button on each list.
- The browser sends deletions, leave and logout after the card moves that wait.

### Test seams

| Seam | Test type | Example |
| --- | --- | --- |
| HTTP API (the main seam) | Vitest against a real PostgreSQL | A person who is not a member asks for a board and gets 404 |
| Browser | A few Playwright tests | A person drags a card to another list, reloads, and the card is still there |

### Phone and visual style

- On a narrow screen, the lists stay side by side and scroll sideways. A part of the next list shows.
- A finger holds a card for 250 ms to pick it up. A swipe scrolls, and a tap opens the card.
- With the keyboard, Space picks up a card and the arrow keys move it. Space, Enter or Tab drops it, and Escape cancels.
- During a drag, the board scrolls more slowly than the library default, so that a person can stop at a list.
- The style is light only: a gray page, white cards, one blue color for the main action and red text for deletion.
- A button or a field has a height of at least 44 pixels.

## Out of scope

- Labels, comments, attachments, notifications, search and live updates.
- Email verification, password change, password reset and account deletion.
- Transfer of ownership.
- An archive or an undo for deletion.
- A "completed" state for a card.
- The selection of a hosting service.

## Slices

- [x] **1. A card moves on a board**: a person signs up, creates a board, adds two lists and a card, and drags the card to the other list. After a reload, the card is still there.
  - `npm install`, `npm run build` and `npm start` run the app with `DATABASE_URL` and `PORT`. The server prepares its own tables.
  - Sign-up logs the person in, and obeys the password and email rules above.
  - The front page shows only the boards of the user.
  - A new board has no lists. A new list and a new card go last.
  - A card moves to a given position in its list or in another list. The order is the same after a reload.
  - A request without a valid session gets 401. A request for a board by a person who is not a member gets 404.
  - The session cookie and the stored token obey the rules above.
  - API tests examine these rules, and one browser test does the drag and the reload.
  - The README tells how to run the app and the tests.
- [x] **2. Log in and log out**: a user logs out and logs in again, also on a public server behind an HTTPS proxy.
  - Login and logout operate as the basic design describes, with a screen for login.
  - The session cookie stays after the browser closes, for as long as the session.
  - The server refuses login attempts above the limit.
  - A session stops after 30 days without use.
  - With `TRUST_PROXY`, the server uses the client address from the proxy, and sets a `Secure` cookie over HTTPS.
- [x] **3. Card details**: a member opens a card, changes its title, description and due date, and deletes it.
  - The card screen shows every field that exists at this time.
  - The board marks an overdue card clearly.
  - The browser sends only the changed fields.
  - The browser asks for confirmation before it deletes the card.
  - A title is not empty and has a maximum of 200 characters. A description can be empty and has a maximum of 10,000.
  - A due date is a real date such as `2027-03-01`, or null. A person can remove it.
  - A card is overdue only when its due date is before today on the device of the viewer.
  - A deleted card leaves no gap in the positions of its list.
  - A person who is not a member gets 404 for a change or a deletion of a card.
  - A click on a card opens it, and a drag still moves it.
- [x] **4. Members**: the owner invites and removes members, a member can leave, and a member assigns a card.
  - The access rules above apply, with 403 for an owner action by a different member.
  - The board shows its members and the assigned member of each card.
  - Only a member of the board can be an assigned member. This applies when a member adds a card and when they change one.
  - An invitation uses the email address without regard to case. An unknown email gives 404 with "no user with that email".
  - An invitation for an existing member fails.
  - A member who is not the owner can leave. The owner cannot leave, and nobody can remove the owner.
  - When a member leaves or is removed, their cards on that board have no assigned member. A new invitation does not restore it.
  - A removed member gets 404 for the board and everything on it.
  - A removal and an assignment at the same time never leave a card assigned to a person who is not a member.
- [x] **5. Manage boards and lists**: the owner renames and deletes a board. Members rename, reorder and delete lists.
  - The deletion of a board or a list also deletes its cards, after a confirmation.
  - A new order of lists is the same after a reload. A list moves to a position from 0, or last if there are fewer lists.
  - Only the owner can rename or delete the board. Other members get 403, and a person who is not a member gets 404.
  - A board or list name obeys the same rules as a new one: not empty, with a maximum of 100 characters.
  - A deleted list leaves no gap in the positions of the lists.
  - A request that waits while its board or list is deleted gets 404.
- [x] **6. Phone and visual style**: the app is pleasant to use, and a person can use the board on a phone.
  - A member can drag a card with touch and with the keyboard. A tap or the Enter key still opens a card.
  - A touch on a list can still scroll the page.
  - The buttons of boards, lists and members are easy to use with a finger (by hand).
  - A new action that deletes something or ends access waits for the card moves that wait.
  - The login screen, the card screen and the member controls also obey the two rules below.
  - The four screens are usable on a narrow screen (by hand).
  - The app looks tidy (by hand).

## Comments

The checks by hand for slice 6 used an emulated phone, 390 pixels wide, with touch:

- The screens are usable, and nothing is cut off.
- The buttons are easy to push.
- A held card goes to the second or the third list, and the scroll does not go past it.
- The screens look tidy. In the list of members, the text of the "Remove" button broke into two lines. This is now corrected.

The check on a real phone was skipped. The user accepted the emulated check for now.
