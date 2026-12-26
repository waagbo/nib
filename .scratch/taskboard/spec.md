# Spec: Taskboard, first version

Status: ready-for-agent

Source: `docs/design.md`, plus the decisions settled while going through it. Terms are as defined in `GLOSSARY.md`.

## Problem Statement

A team needs one shared place to see what work there is, who has it, when it is due and how far it has come. Without it, that picture is scattered and each person's view of it differs.

## Solution

A web app where a team keeps its work on **Boards**. A Board has **Lists** side by side, and a List has **Cards** that **Members** drag from List to List as the work moves on. The order is the same for everyone and survives a reload. Only a Board's Members can see or change it. It works on a desktop and on a phone.

## User Stories

### Signing up and logging in

1. As a visitor, I want to sign up with my name, email and password, so that I can start using the app at once, already logged in.
2. As a visitor, I want to be told when my email is already taken, however I capitalise it, so that I log in instead of making a second User.
3. As a visitor, I want to be told when my password is shorter than 8 characters, so that I can choose a valid one.
4. As a User, I want to log in with my email and password, so that I reach my Boards.
5. As a User, I want a clear message when the email or password is wrong, so that I can try again.
6. As a User, I want to stay logged in across reloads, so that I don't log in every time.
7. As a User, I want to log out, so that others using my device cannot see my Boards.
8. As a User whose login has ended, I want to be sent to the log in screen, so that I'm not left on a screen that no longer works.

### Boards

9. As a User, I want the front page to show the Boards I am a Member of, so that I can find my work.
10. As a new User with no Boards, I want an obvious way to make one, so that I know what to do first.
11. As a User, I want to create a Board and become its Owner, so that I can organise a team's work.
12. As a Member, I want to open a Board and see its Lists, Cards and Members, so that I have the whole picture.
13. As a Member, I want to rename a Board, so that its name stays accurate.
14. As an Owner, I want to delete a Board after confirming, so that finished work is cleared away without accidents.

### Members

15. As a Member, I want to see who the Members are and who the Owner is, so that I know who I'm working with.
16. As an Owner, I want to Invite a User by the email they signed up with, so that they can work on the Board at once.
17. As an Owner, I want to be told when no User has that email, so that I can correct it or ask the person to sign up.
18. As an Owner, I want to be told when that User is already a Member, so that I don't wonder whether the Invite worked.
19. As an Owner, I want to remove a Member, so that they can no longer see or change the Board.
20. As a Member other than the Owner, I want to leave a Board, so that it no longer appears among mine.
21. As a Member, I want Cards to lose their Assignee when that Member leaves or is removed, so that no Card belongs to someone outside the Board.
22. As a User who is not a Member, I want a Board to be indistinguishable from one that doesn't exist, so that nobody can probe for other teams' Boards.

### Lists

23. As a Member, I want to add a List, which is placed last, so that I can shape the Board around how we work.
24. As a Member, I want to rename a List, so that its name stays accurate.
25. As a Member, I want to reorder Lists, so that they follow the flow of the work.
26. As a Member, I want to delete a List and its Cards after confirming, so that I can tidy the Board without accidents.

### Cards

27. As a Member, I want to add a Card with a title to a List, placed last, so that I can record work quickly.
28. As a Member, I want to open a Card on top of the Board and see every field, so that I get the detail without losing my place.
29. As a Member, I want to edit a Card's title, description, due date and Assignee and save them together, so that changes happen only when I mean them to.
30. As a Member, I want to be asked before unsaved changes are discarded, so that I don't lose what I typed.
31. As a Member, I want to clear a due date or Assignee, so that the Card reflects that there is none.
32. As a Member, I want to choose an Assignee only among the Board's Members, so that the work goes to someone who can see it.
33. As a Member, I want each Card on the Board to show its title, due date and Assignee, so that I can scan the Board.
34. As a Member, I want an **Overdue** Card clearly marked, so that I notice work that has slipped.
35. As a Member, I want to delete a Card after confirming, so that I can remove work we won't do.

### Moving things

36. As a Member, I want to drag a Card to another place in its List, so that the order shows what comes first.
37. As a Member, I want to drag a Card to another List, including an empty one, so that the Board shows how far the work has come.
38. As a Member, I want a dragged Card to stay where I dropped it while it is being saved, so that moving feels immediate.
39. As a Member, I want the order to be the same for everyone and still there after a reload, so that the team shares one picture.
40. As a phone user, I want to press and hold to drag, so that an ordinary swipe still scrolls.
41. As a phone or keyboard user, I want a "Move to list" choice on the open Card, so that I can move it without dragging across off-screen Lists.
42. As a phone user, I want every screen and action to be usable on a small screen, so that I can keep the Board up to date away from my desk.

### When things go wrong

43. As a Member, I want my save to change only the fields I edited, so that I don't overwrite a teammate's change to another field.
44. As a Member, I want a message and a reloaded Board when I act on something already deleted, so that I see the current state.
45. As a Member, I want a failed change to be reported and the screen put back to the true state, so that I never think something was saved when it wasn't.
46. As a removed Member with the Board still open, I want my next action to take me to my Boards with a message, so that I understand why the Board is gone.

### Running it

47. As the person running the app, I want `npm install`, `npm run build` and `npm start` to be all it takes, so that setup is quick.
48. As the person running the app, I want the server to prepare its own tables at start, safely on every restart, so that there is no separate database step.
49. As a developer, I want run and test instructions in the README, so that I can get going without asking.

## Implementation Decisions

### Stack

- TypeScript for both server and browser.
- Browser: React built with Vite, with dnd-kit for drag and drop.
- Server: one Fastify server on Node.js that serves both the API and the built user interface. Opening or reloading any screen's address serves the app.
- Data: PostgreSQL is the only data store, used with plain SQL through `pg`, no ORM. Login sessions are stored in PostgreSQL.
- Configuration: `DATABASE_URL` and `PORT` (3000 when not set).

### Data

- Stored: Users, sessions, Boards (name, Owner), Board membership, Lists (Board, name, position), Cards (List, title, description, due date, Assignee, position).
- Emails are unique regardless of capitals. Passwords are stored only as salted hashes made with a slow password-hashing function.
- The Owner is always a Member.
- Deleting a Board removes its Lists, Cards and memberships. Deleting a List removes its Cards.
- A due date is a calendar date with no time or time zone, and must come through the database and API unchanged.
- Positions count from 0 and stay contiguous after every add, move and delete, including when several requests arrive at once.

### API

JSON in and out, the login in a cookie, errors as a fitting status code with `{ "error": "what went wrong" }`.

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
| `DELETE /api/lists/:id` | | 204 |
| `POST /api/lists/:id/cards` | `title`, and optionally the other fields | 201, the card, placed last |
| `PATCH /api/cards/:id` | any of `title`, `description`, `dueDate`, `assigneeId` | 200, the card |
| `POST /api/cards/:id/move` | `listId`, `position` | 200, the card |
| `DELETE /api/cards/:id` | | 204 |

Shapes:

- User: `{ id, name, email }`
- Board: `{ id, name, ownerId }`. `GET /api/boards/:id` adds `members` (users) and `lists`, in order.
- List: `{ id, name, position }`. On a board it also has `cards`, in order.
- Card: `{ id, listId, title, description, dueDate, assigneeId, position }`. `dueDate` is a date such as `2027-03-01`, or null. `assigneeId` is a Member of the Board, or null.

### Permissions

- Without a login, everything except signup and login answers 401.
- A Board, List or Card on a Board the User is not a Member of answers 404.
- Only the Owner can Invite, remove other Members and delete the Board. A Member who tries gets 403.
- A Member other than the Owner can remove themselves, using the member removal request. The Owner can never leave or be removed.
- Every other change is open to all Members.

### Behaviour

- No live updates. The last save wins.
- A move to a position past the end goes to the end.
- An Invite for an email with no User answers 404 with a "no user with that email" message. Nothing is sent. This lets a logged-in User learn whether an email has signed up, which is accepted.
- Removing a Member, or a Member leaving, clears them as Assignee on that Board only.
- A Card is Overdue from the day after its due date, by the viewer's local date. This is worked out in the browser, and applies in every List.
- The open Card has a Save button that saves the edits together, sending only the changed fields. Closing with unsaved changes asks first.
- "Move to list" is offered on the open Card and uses the move request.
- Deleting a Board, List or Card asks for confirmation.

## Testing Decisions

- A good test checks what a User or an API client can observe: status codes, response bodies and what is on screen. It does not check table contents, internal functions or component structure, so the inside can change without breaking it.
- **Primary seam: the HTTP API**, against a real PostgreSQL, with no mocks. This covers accounts, permissions, validation, ordering (including concurrent adds and moves), removal of Members, cascading deletes and preparing tables on an empty and on an existing database.
- **Second seam: the browser**, a few tests of the main flows against the built app: sign up and log in; make a Board, List and Card; edit and save a Card; Invite a Member; drag a Card and reload, at desktop and at phone size; and the Overdue mark. It covers only what the API seam cannot.
- Prior art: none, as the repository has no code yet.

## Out of Scope

- Labels, comments, attachments, notifications and search.
- Live updates while someone else is working on the same Board.
- Password reset and profile editing.
- Transfer of ownership.
- Invites to people who have not signed up, and Invites that need accepting.
- Any notion of a finished Card or a special "Done" List.
- Hosting and deployment.

## Further Notes

These details were not discussed. They are proposed defaults and can be changed:

- Names and titles are trimmed and must not be empty. A description may be empty. All have sensible length limits.
- Invalid input answers 400, including a negative or non-whole position, an impossible date, an Assignee who is not a Member, and a move to a List on another Board.
- An email already taken at signup, or inviting an existing Member, answers 409. A wrong email or password at login answers 401 without saying which was wrong.
- A login lasts 30 days. The cookie is not readable by scripts, is not sent on cross-site requests that change data, and is marked secure when served over HTTPS.
