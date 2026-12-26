# Taskboard: spec for the first version

Status: ready-for-agent

Source: `docs/design.md` and the decisions made in the design interview. Terms are defined in `GLOSSARY.md`.

## Problem Statement

A team needs one shared place to keep its work and see how it is moving along: what is waiting, what is being done, who has it, and what is late. Without that, the team has no common order of work and no reliable view of who is doing what.

## Solution

Taskboard is a web app where a team keeps its work on Boards. A Board has Lists side by side, such as "To do", "Doing" and "Done". A List has Cards, which Members drag from List to List as the work moves on. The order is the same for every Member and survives a reload. Only Members of a Board can see or change it. It is pleasant to use on a desktop and usable on a phone.

## User Stories

### Signing up and logging in

1. As a visitor, I want to sign up with my name, email and password, so that I can start using the app and be logged in straight away.
2. As a visitor, I want to be told when the email is already taken, in any letter case, so that I know to log in instead.
3. As a visitor, I want to be told when my password is shorter than 8 characters, so that I can choose a longer one.
4. As a User, I want to log in with my email and password, so that I can reach my Boards.
5. As a User, I want to type my email in any letter case, so that capitals don't lock me out.
6. As a User, I want a clear message when my email or password is wrong, so that I can try again.
7. As a User, I want to stay logged in for 30 days, so that I don't have to log in on every visit.
8. As a User, I want logging out to really end my session, so that a copy of my cookie is useless afterwards.
9. As a User, I want to be sent to the log in screen when my session has ended, so that I understand why nothing loads.
10. As a User on a local network without HTTPS, I want logging in to work from my phone, so that I can try the app there.

### Boards

11. As a User, I want the front page to show the Boards I am a Member of, so that I can open the one I need.
12. As a User, I want to create a Board and become its Owner, so that my team has a place for its work.
13. As a User, I want a new Board to start with no Lists, so that I can set it up my own way.
14. As a Member, I want to rename a Board, so that its name stays accurate.
15. As an Owner, I want to delete a Board after confirming, so that finished work doesn't clutter the front page and I don't delete it by accident.
16. As a Member who is not the Owner, I want not to be able to delete the Board, so that the team's work is safe.

### Members

17. As a Member, I want to see who the Members are and who the Owner is, so that I know who shares the Board.
18. As a Member, I want to invite a User by the email they signed up with, so that they can work on the Board at once.
19. As a Member, I want to be told when no User has that email, so that I can ask the person to sign up first.
20. As a Member, I want to be told when the person is already a Member, so that I don't wonder whether the invitation worked.
21. As an Owner, I want to remove a Member, so that they can no longer see or change the Board.
22. As a Member, I want to leave a Board, so that it no longer appears on my front page.
23. As an Owner, I want not to be removable, so that a Board always has its Owner.
24. As a Member, I want the Cards of someone who left or was removed to become unassigned, so that it is clear the work needs a new Assignee.
25. As a removed Member who still has the Board open, I want to be told it is no longer available and be taken to my Boards, so that I'm not left on a dead screen.
26. As someone who is not a Member, I want a Board to look as if it doesn't exist, so that nothing about other teams is revealed.

### Lists

27. As a Member, I want to add a List, placed last, so that I can add a stage of work.
28. As a Member, I want to rename a List, so that it describes its stage.
29. As a Member, I want to reorder Lists, so that they follow the way the team works.
30. As a Member, I want to delete a List and its Cards after confirming, so that I can tidy the Board without losing work by accident.

### Cards

31. As a Member, I want to add a Card to a List by giving a title, so that I can capture work quickly.
32. As a Member, I want to open a Card on top of the Board and see every field, so that I keep my place on the Board.
33. As a Member, I want to edit a Card's title, description, due date and Assignee and save them with a button, so that I decide when changes take effect.
34. As a Member, I want a warning when I close a Card with unsaved changes, so that I don't lose what I wrote.
35. As a Member, I want line breaks in a description to be kept, so that notes stay readable.
36. As a Member, I want to clear a due date or an Assignee, so that the Card reflects the current plan.
37. As a Member, I want to choose the Assignee only among the Board's Members, so that work goes to someone who can see it.
38. As a Member, I want to delete a Card after confirming, so that I can remove work that no longer matters.
39. As a Member, I want each Card on the Board to show its title, due date and Assignee, so that I can scan the Board.
40. As a Member, I want Overdue Cards clearly marked, so that I notice late work.
41. As a Member, I want a Card due today not to be marked Overdue, so that I have the whole day to finish it.
42. As a Member, I want to be told when a title or name is blank or too long, so that I can fix it.

### Moving Cards

43. As a Member, I want to drag a Card to another place in its List, so that I can set priorities.
44. As a Member, I want to drag a Card to another List, including an empty one, so that the Board shows progress.
45. As a Member, I want the order to be the same for everyone and still there after a reload, so that the team shares one picture.
46. As a phone user, I want to press and hold to drag and swipe normally to scroll, so that I don't move Cards by accident.
47. As a Member, I want a "Move to" control on the open Card for List and position, so that I can move a Card far, or without dragging.
48. As a Member, I want my move to apply even if my screen was out of date, so that I'm not blocked by other people's changes.
49. As a Member, I want to see an error when the Card or List I act on no longer exists, so that I know why nothing happened.
50. As a Member, I want the Board to reload after each of my changes and when I return to the tab, so that I see what others did.

### General

51. As a User, I want a tidy and pleasant interface, so that I enjoy using it.
52. As a phone user, I want the Board to be usable on a small screen, so that I can work away from my desk.
53. As a User, I want failures shown in plain words, so that I know what to do.
54. As the person running the app, I want `npm install`, `npm run build` and `npm start` to be all it takes, so that setup is simple.
55. As the person running the app, I want the server to prepare and upgrade its own tables when it starts, so that I never run database steps by hand.

## Implementation Decisions

### Stack

- TypeScript for both server and browser code. One Node.js server delivers the API and the built user interface.
- Fastify for the server. PostgreSQL is the only data store, accessed with plain SQL through `pg`.
- Numbered migrations run at startup.
- React built with Vite for the browser. dnd-kit for dragging.
- Configuration comes from `DATABASE_URL` and `PORT` (3000 when unset).

### Data

- Stored: Users, sessions, Boards, Board memberships, Lists and Cards.
- Emails are unique regardless of letter case. Passwords are stored only as salted hashes.
- A Board has exactly one Owner, who is also a Member.
- A Card's Assignee is a Member of its Board or empty. Ending a membership empties the Assignee on that Board's Cards in the same transaction, and inviting the person again doesn't restore it.
- A due date is a calendar date with no time or timezone, and must not shift between server, database and browser.
- Positions count from 0 and stay contiguous among a Board's Lists and among a List's Cards, including after deletes and simultaneous moves. Changes to order are atomic.
- Deleting a Board removes its memberships, Lists and Cards. Deleting a List removes its Cards.

### API

JSON in and out. Errors have a fitting status code and the body `{ "error": "what went wrong" }`.

| Request | Body | Answer |
| --- | --- | --- |
| `POST /api/signup` | `name`, `email`, `password` | 201, the user; also logs in |
| `POST /api/login` | `email`, `password` | 200, the user |
| `POST /api/logout` | | 204 |
| `GET /api/me` | | 200, the user, or 401 |
| `GET /api/boards` | | 200, an array of boards |
| `POST /api/boards` | `name` | 201, the board |
| `GET /api/boards/:id` | | 200, the board with everything on it |
| `PATCH /api/boards/:id` | `name` | 200, the board |
| `DELETE /api/boards/:id` | | 204 |
| `POST /api/boards/:id/members` | `email` | 201, the user |
| `DELETE /api/boards/:id/members/:userId` | | 204 |
| `POST /api/boards/:id/lists` | `name` | 201, the list, placed last |
| `PATCH /api/lists/:id` | `name` and/or `position` | 200, the list |
| `DELETE /api/lists/:id` | | 204, its cards are deleted too |
| `POST /api/lists/:id/cards` | `title`, and optionally the other fields | 201, the card, placed last |
| `PATCH /api/cards/:id` | any of `title`, `description`, `dueDate`, `assigneeId` | 200, the card |
| `POST /api/cards/:id/move` | `listId`, `position` | 200, the card |
| `DELETE /api/cards/:id` | | 204 |

Shapes:

- User: `{ id, name, email }`
- Board: `{ id, name, ownerId }`. `GET /api/boards/:id` adds `members` (users) and `lists`, in order.
- List: `{ id, name, position }`. On a board it also has `cards`, in order.
- Card: `{ id, listId, title, description, dueDate, assigneeId, position }`. `dueDate` is a date such as `2027-03-01`, or null. `assigneeId` is a member of the board, or null.
- `position` counts from 0. Moving something to a position puts it there, and the others make room. A position past the end means last.

### Access

- A session is kept in PostgreSQL, lasts 30 days and is deleted on logout.
- The session cookie is always `HttpOnly` and `SameSite=Lax`. It is `Secure` when the request arrives over HTTPS, including through a proxy that says so.
- Every Board, List and Card request checks membership of the Board it belongs to. A non-Member gets 404.
- Only the Owner may delete the Board or remove another Member (403 otherwise). Any Member may rename the Board, invite, leave, and change Lists and Cards.
- Leaving uses the member removal request with one's own user id. The Owner cannot leave or be removed.
- Inviting an email with no User is an error, and no email is sent. Inviting an existing Member gets 409, as does signing up with a taken email.

### Validation

- Names and titles can't be blank and are limited to 200 characters. Descriptions are plain text, limited to 10,000 characters.
- Passwords need at least 8 characters.

### Browser behaviour

- Screens: log in / sign up, My boards, Board, and Card (opens on top of the Board).
- The Board reloads after every change and when the tab regains focus. The last move wins.
- A Card is Overdue from the day after its due date, by the viewer's local date, in every List.
- Touch: press and hold to drag, swipe to scroll. The open Card has a "Move to" control.
- Lists are reordered with "Move left" and "Move right" buttons.
- Saving an open Card is explicit, with a warning on closing with unsaved changes. Deleting a Card, List or Board asks for confirmation.

## Testing Decisions

- A good test checks behaviour a user or client can observe (status codes, response bodies, what a later request returns), never table layout or internal functions.
- **One main seam: the HTTP API**, against a real PostgreSQL. Tests set up state through the API too.
- Covered there: signup, login, logout and sessions; the cookie flags; access rules for Owner, Member and non-Member on every Board, List and Card request; inviting, removing and leaving, including unassignment; ordering after adds, moves, deletes, out-of-range positions and simultaneous moves; validation and error bodies; due dates coming back unchanged; startup on an empty and on an already prepared database.
- The user interface has no automated tests. The main flows are checked by hand in a real browser at desktop and phone widths, including dragging, touch dragging, the Overdue mark and the unsaved-changes warning.
- There is no prior art: the repository has no code yet.

## Out of Scope

- Labels, comments, attachments, notifications, search.
- Live updates while someone else is working on the same Board.
- Password reset and login rate limiting. Without rate limiting, passwords are open to repeated guessing if the app is on the public internet.
- Ownership transfer, deleting a User, and invitations by email message.

## Further Notes

These details were not discussed in the interview and were filled in while writing. Change any that are wrong:

- Invalid input gets 400, including an Assignee who isn't a Member, a negative position, and moving a Card to a List on another Board.
- A missing or expired session gets 401, as does a wrong email or password.
- Inviting an email with no User gets 404.
- Email uniqueness and login ignore letter case.
- Blank means empty or only spaces.
