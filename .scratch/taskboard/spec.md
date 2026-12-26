# Spec: Taskboard, first version

Status: ready-for-agent

Sources: `docs/design.md` (the basic design) and the decisions agreed while grilling it. Terms are those of `GLOSSARY.md`. The design's API table and data shapes are part of this spec and are not repeated in full here. Where this spec is more precise than the design, follow the spec.

## Problem Statement

A team needs to see what work there is, who has it, when it is due and how far it has come. Everyone on the team needs to see the same thing, in the same order, from a computer or a phone, and nobody outside the team should see it.

## Solution

A web app of shared Boards. A Board has Lists side by side, a List has Cards, and Members drag Cards from List to List as the work moves on. The Owner of a Board decides who its Members are. The order of Lists and Cards is stored, so it is the same for every Member and survives a reload.

## User Stories

### Signing up and logging in

1. As a visitor, I want to sign up with my name, email and password, so that I can use the app and be invited to Boards.
2. As a visitor, I want to be logged in as soon as I have signed up, so that I can start at once.
3. As a visitor, I want to be told when an email is already in use, so that I know to log in instead.
4. As a visitor, I want to be told what is wrong with what I entered, so that I can correct it.
5. As a User, I want to log in with my email and password, with the email in any letter case, so that I get to my Boards.
6. As a User, I want a clear message when my email or password is wrong, so that I can try again.
7. As a User, I want to stay logged in for 30 days, so that I do not have to log in on every visit.
8. As a User, I want to log out, so that others using the same device cannot see my Boards.
9. As a User whose login has ended, I want to be taken to the log in screen, so that I am not left on a screen that no longer works.

### Boards

10. As a User, I want the front page to show the Boards I am a Member of, so that I can open the one I need.
11. As a User, I want to create a Board and become its Owner, so that my team has a place for its work.
12. As a User, I want a new Board to start with no Lists, so that I can set it up my own way.
13. As a Member, I want to rename a Board, so that its name stays accurate.
14. As an Owner, I want to delete a Board after confirming, so that finished work disappears and I do not lose it by accident.
15. As a Member, I want to see everything on a Board when I open it, so that I get the whole picture.
16. As a Member, I want Boards to be hidden from everyone who is not a Member, so that our work stays private.

### Members

17. As a Member, I want to see who the Members of a Board are and who the Owner is, so that I know who I am working with.
18. As an Owner, I want to Invite a User by the email they signed up with, so that they get access at once.
19. As an Owner, I want to be told when nobody has signed up with that email, so that I can ask the person to sign up first.
20. As an Owner, I want to be told when the person is already a Member, so that I know nothing more is needed.
21. As an Owner, I want to remove a Member, so that people who have left the work lose access.
22. As a Member, I want to leave a Board, so that it no longer shows among mine.
23. As an Owner, I want Cards assigned to a removed or departed Member to become unassigned, so that no Card points to someone without access.

### Lists

24. As a Member, I want to add a List, placed last, so that I can add a step to our work.
25. As a Member, I want to rename a List, so that its name stays accurate.
26. As a Member, I want to reorder Lists by dragging a List's header, so that they follow the way we work.
27. As a Member, I want "Move left" and "Move right" in a List's menu, so that I can reorder Lists without dragging, for instance on a phone.
28. As a Member, I want to delete a List and its Cards after confirming, so that I can tidy up without losing work by accident.

### Cards

29. As a Member, I want to add a Card with a title, placed last in its List, so that I can note work quickly.
30. As a Member, I want to open a Card on top of the Board and see every field, so that I keep my place.
31. As a Member, I want to edit a Card's title, description, due date and Assignee, then Save or Cancel, so that nothing changes by accident.
32. As a Member, I want to clear a Card's due date or Assignee, so that I can undo setting them.
33. As a Member, I want to choose the Assignee among the Members of the Board, the Owner included, so that it is clear who has the work.
34. As a Member, I want to delete a Card after confirming, so that I do not lose it by accident.
35. As a Member, I want each Card on the Board to show its title, due date and Assignee, so that I can scan the work.
36. As a Member, I want an Overdue Card to be clearly marked, so that I notice it.

### Moving Cards

37. As a Member, I want to drag a Card to another place in its List, so that I can put the work in order.
38. As a Member, I want to drag a Card to another List, including an empty one, so that the Board shows how far the work has come.
39. As a Member, I want to choose a List and position from the open Card, so that I can move it without dragging, with a keyboard or on a phone.
40. As a Member on a phone, I want to press and hold to drag, so that swiping still scrolls the Board.
41. As a Member, I want the order to be the same for everyone and still there after a reload, so that we can trust it.

### Working at the same time, and on a phone

42. As a Member, I want saving to change only the fields I edited, so that I do not overwrite a colleague's changes to other fields.
43. As a Member, I want a message and a reloaded Board when what I acted on is gone, so that I can carry on from the current state.
44. As a Member, I want to be told when a change could not be saved, so that I do not believe it was.
45. As a Member, I want the Board to be usable on a phone, so that I can work away from my desk.
46. As a Member, I want the app to be tidy and pleasant to use, so that I want to keep using it.

### Running the app

47. As the person running the app, I want `npm install`, `npm run build` and `npm start` to be all it takes, so that setting it up is easy.
48. As the person running the app, I want the server to prepare its own tables when it starts, and to keep the data on later starts, so that I have no manual database steps.

## Implementation Decisions

### Stack

- TypeScript throughout. React built with Vite in the browser, dnd-kit for drag and drop, Fastify on the server.
- PostgreSQL is the only data store, reached with plain SQL through `pg`. No ORM. A small migration step runs at startup.
- One Node.js server delivers both the API and the built user interface.
- The server reads `DATABASE_URL` and `PORT` (3000 when not set) from the environment.

### Modules

- **Accounts and sessions**: sign up, log in, log out, and finding the User behind a request.
- **Board access**: one place that decides, for a User and a Board (or a List or Card on it), whether they are an outsider, a Member or the Owner. Every Board, List and Card route goes through it.
- **Ordering**: one place that inserts, moves and removes Lists and Cards while keeping positions numbered from 0 without gaps. Changes are made in transactions, so that simultaneous requests cannot leave duplicate or missing positions.
- **Browser**: the four screens in the design (log in / sign up, my boards, board, card), and one API client that handles errors the same way everywhere.

### Data

- Users, sessions, Boards, Board memberships, Lists and Cards.
- A Board records its Owner, who is also one of its Members. Ownership cannot be transferred.
- Deleting a Board deletes its Lists, Cards and memberships. Deleting a List deletes its Cards.
- Removing a membership unassigns that User's Cards on that Board only. Inviting them back does not restore the assignments.
- A due date is a calendar date with no time or time zone.

### Permissions

| Action | Who |
| --- | --- |
| Invite, remove another Member, delete the Board | Owner |
| Leave the Board | any Member except the Owner |
| See and rename the Board; all work on Lists and Cards | any Member |

### API behaviour beyond the design

- Not logged in: 401. Wrong email or password: 401.
- An outsider asking for a Board, or a List or Card on it: 404, the same as if it did not exist.
- A Member attempting an Owner-only action: 403.
- Missing or invalid input: 400.
- Email already signed up, or User already a Member: 409.
- Inviting an email nobody has signed up with: 404.
- Removing someone who is not a Member: 404. The Owner trying to remove themselves: 400.
- Assigning a Card to someone who is not a Member: 400.
- Moving a Card to a List on another Board: 400, or 404 if the requester cannot see that Board.
- A position past the end means last. A negative or non-integer position: 400.
- Errors have the body `{ "error": "what went wrong" }`.

### Behaviour in the browser

- A Card is Overdue from the day after its due date, by the viewer's local calendar, in every List.
- There are no version checks or conflict dialogs: the last write wins, and a save sends only the changed fields.
- Card edits are explicit (Save, Cancel). Deleting a Board, List or Card asks for confirmation.
- On touch screens, dragging starts with press and hold.

### Accounts

- Emails are unique regardless of letter case. Passwords are at least 8 characters. Logins last 30 days.

### Smaller details

These were left to the implementer and may be changed without reopening the decisions above.

- Lengths, after trimming for names and titles: User, Board and List names 1 to 100 characters; Card titles 1 to 200; descriptions up to 10,000; emails up to 254; passwords up to 200.
- Passwords are stored as salted scrypt hashes. Sessions are stored in PostgreSQL and deleted on logout. The cookie is HttpOnly and SameSite=Lax, and Secure when served over HTTPS, so that plain HTTP on localhost still works.

## Testing Decisions

- One seam: the HTTP API of the server, running against a real PostgreSQL database. `npm test` runs these tests.
- A good test makes requests and checks status codes, bodies and what later requests return. It does not inspect tables or call internal functions, and it does not mock the database.
- Covered: every route in the design's table; the permissions and error cases above; positions after adding, moving and deleting, including simultaneous moves; the effects of removing a Member and of deleting a List or Board; and data surviving a server restart.
- Tests use a database of their own, separate from the one in `DATABASE_URL`, so that running them cannot destroy real data.
- Drag and drop, the phone layout, the Overdue marking and the screens in general are checked by hand in a real browser. There is no automated browser test suite.
- There is no prior art: the repository has no code yet.

## Out of Scope

- Labels, comments, attachments, notifications, search and live updates.
- Pending invitations and any sending of email.
- Email verification, password reset and account deletion.
- Limits on login attempts.
- Transfer of ownership.

## Further Notes

- Without a limit on login attempts, passwords can be guessed repeatedly. Add one before the app is exposed to the internet.
