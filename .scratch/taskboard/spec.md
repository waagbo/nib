# Spec: Taskboard, first version

Status: ready-for-agent

Terms in this spec are those of `GLOSSARY.md`. The basic design is `docs/design.md`. Its request table, answer shapes and technology requirements are part of this spec. This spec adds the decisions the design left open.

## Problem Statement

A team needs one shared place to see what work there is, how far along it is, when it is due and who has it. Without that, people have to ask each other, work gets forgotten and due dates pass unnoticed.

## Solution

A small web app where the team keeps its work on **Boards**. A Board has **Lists** side by side, and each List has **Cards** that people move along as the work progresses. A Card shows its title, **Due date** and **Assignee**, and is clearly marked when **Overdue**. Only **Members** can see or change a Board. It is tidy, pleasant to use and usable on a phone.

## User Stories

### Accounts

1. As a visitor, I want to sign up with my name, email and password, so that I can start using Taskboard.
2. As a visitor, I want to be logged in as soon as I sign up, so that I don't have to enter my details twice.
3. As a visitor, I want to be told when my email is already in use, so that I know to log in instead.
4. As a visitor, I want to be told what is wrong with my sign-up details, so that I can correct them.
5. As a User, I want to log in with my email and password, however I capitalise the email, so that I can reach my Boards.
6. As a User, I want a clear message when my login fails, so that I can try again.
7. As a User, I want to stay logged in for 30 days, so that I don't have to log in on every visit.
8. As a User, I want to log out, so that others using my device can't see my work.
9. As a User whose login has ended, I want to be sent to the login screen, so that I understand why nothing works.

### Boards

10. As a User, I want the front page to show the Boards I am a Member of, so that I can open the one I need.
11. As a new User, I want the front page to tell me I have no Boards and how to make one, so that I know what to do.
12. As a User, I want to create a Board with a name and become its Owner, so that my team has a place for its work.
13. As a Member, I want a new Board to start empty with a clear "Add a list" prompt, so that I can set it up my way.
14. As a Member, I want to rename a Board, so that its name stays accurate.
15. As an Owner, I want to delete a Board after confirming, so that finished work doesn't clutter the front page and I can't delete it by accident.

### Members

16. As a Member, I want to see who the Members of a Board are, so that I know who can see it.
17. As a Member, I want to add a User by their email and have it take effect at once, so that they can start right away.
18. As a Member, I want to be told when no User has that email, so that I can check it or ask them to sign up.
19. As a Member, I want to be told when the person is already a Member, so that I don't wonder whether it worked.
20. As an Owner, I want to remove a Member after confirming, so that people who have left the team lose access.
21. As a Member, I want to leave a Board after confirming, so that it no longer shows on my front page.
22. As a Member, I want the Cards of someone who was removed or left to become unassigned, so that I can give the work to someone else.
23. As an Owner, I want to be the only one who can delete the Board or remove other people, so that nobody else can take it apart.
24. As a User who is not a Member, I want a Board to be completely hidden from me, so that each team's work stays private.

### Lists

25. As a Member, I want to add a List, which is placed last, so that I can describe a new stage of work.
26. As a Member, I want to rename a List, so that it matches how we work.
27. As a Member, I want to reorder Lists, by dragging or with "Move left" and "Move right" in the List's menu, so that they follow our flow.
28. As a Member, I want to delete a List and its Cards after confirming, so that I can tidy up without losing work by accident.

### Cards

29. As a Member, I want to add a Card with just a title, placed last in its List, so that capturing work is quick.
30. As a Member, I want each Card on the Board to show its title, Due date and Assignee, so that I can read the state of the work at a glance.
31. As a Member, I want Overdue Cards clearly marked in every List, so that nothing slips by unnoticed.
32. As a Member, I want to open a Card on top of the Board and see every field, so that I can read it without losing my place.
33. As a Member, I want to edit the title and description and have each saved when I finish editing it, so that there is no Save button to forget.
34. As a Member, I want to set and clear the Due date, so that plans can change.
35. As a Member, I want to pick one Member as Assignee, or nobody, so that it is clear who has the work.
36. As a Member, I want to be told when a change could not be saved, so that I don't believe it was kept.
37. As a Member, I want to delete a Card after confirming, so that dropped work goes away and nothing is deleted by accident.

### Moving Cards

38. As a Member, I want to drag a Card to another place in its List, so that the order shows priority.
39. As a Member, I want to drag a Card to another List, including an empty one, so that the Board shows progress.
40. As a Member, I want the order to be the same for everyone and still there after a reload, so that we all work from one picture.
41. As a Member, I want to be told and see the true order if a move fails, so that the screen doesn't mislead me.
42. As a phone user, I want to press and hold to drag, so that an ordinary swipe still scrolls.
43. As a Member, I want to move an open Card to a chosen List and position without dragging, so that I can do it on a small screen or without fine pointer control.

### Working together and on a phone

44. As a Member, I want the Board to reload when I return to the browser tab, so that I see what others have done.
45. As a Member, I want a message and a fresh Board when I act on something someone else has deleted, so that I can carry on.
46. As a phone user, I want to do everything on a Board that I can do on a computer, so that I can work away from my desk.

## Implementation Decisions

### Stack and delivery

- TypeScript throughout. One Node.js server (Express) serves both the API and the built user interface.
- PostgreSQL is the only data store, used through `pg` with plain SQL and no ORM.
- The browser app is React built with Vite, with dnd-kit for dragging.
- `npm install`, `npm run build` and `npm start` run it. The server reads `DATABASE_URL` and `PORT` (default 3000) and prepares its own tables on startup. Starting again against the same database must keep the data.
- Loading or reloading any screen's address serves the app.

### Data

- Stored: Users, login sessions, Boards, Board memberships, Lists and Cards.
- The Owner is a Member like any other, and is also recorded on the Board.
- Emails are unique ignoring case.
- Passwords are stored hashed.
- Due date is a calendar date with no time or time zone. It travels as `YYYY-MM-DD` or null and must not shift by a day between database, server and browser.
- Positions count from 0 and stay without gaps within their Board or List, including after deletes and moves. A reorder is atomic, so that concurrent requests cannot leave duplicates or gaps.

### API

The request table in `docs/design.md` is the contract. In addition:

- Errors are `{ "error": "what went wrong" }` with these status codes:

| Situation | Status |
| --- | --- |
| Missing or invalid input | 400 |
| Not logged in, or wrong email or password | 401 |
| A Member attempting an Owner-only action | 403 |
| Removing the Owner, by anyone including the Owner | 403 |
| Anything on a Board the User is not a Member of, including its Lists and Cards | 404 |
| Something that does not exist | 404 |
| Adding an email that no User has ("No user with that email") | 404 |
| Signing up with an email already in use | 409 |
| Adding someone who is already a Member | 409 |

- Names (User, Board, List) and Card titles cannot be blank. Passwords have at least 8 characters.
- The login is a session stored in PostgreSQL, referred to by an HTTP-only cookie, lasting 30 days. Logging out ends the session on the server.
- Any Member may rename the Board, add Members, and manage Lists and Cards. Only the Owner may delete the Board or remove another Member. A Member leaves by removing themselves.
- Removing a Member, or their leaving, unassigns their Cards on that Board only. Adding them again does not restore the assignments.
- An Assignee must be a Member of the Card's Board (400 otherwise).
- A Card can only move between Lists of the same Board.
- A position past the end puts the item last. A negative or non-integer position is invalid.
- Concurrent edits are last write wins.

### Interface

- Four screens: log in / sign up, My boards, Board, and Card (opened on top of the Board).
- A Card is Overdue when its Due date is before today by the viewer's local date. A Card due today is not Overdue.
- Deleting a Board, List or Card, removing a Member and leaving a Board each ask for confirmation.
- The open Card saves each field when the User finishes editing it, and has a "Move to list / position" control.
- Each List's menu has "Move left" and "Move right".
- Touch dragging starts with press-and-hold.
- The Board reloads when the browser tab regains focus. An action that fails with "not found" shows a message and reloads; if the Board itself is gone or access was lost, the User lands on My boards.

## Testing Decisions

- A good test checks only what a User or API client can observe: responses, and what is on screen. It does not check tables, internal functions or component state, so the insides can change freely.
- There is one seam, the running server with a real PostgreSQL behind it, exercised in two ways. No mocks of the database.
- **API tests** cover most behaviour: every request in the table, each error status above, membership and Owner rights (including that non-members get 404 on every Board, List and Card route), unassignment on removal, ordering after adds, moves and deletes, concurrent moves, and data surviving a server restart.
- **Browser tests**, a few, against the built app cover what the API cannot: dragging a Card within and between Lists and finding the order after a reload, the Overdue mark, field-by-field saving, and a phone-sized touch screen including press-and-hold.
- Tests run in their own throwaway schema, leaving existing data in the database alone.
- There is no prior art: the repository has no code or tests yet.

## Out of Scope

- Labels, comments, attachments, notifications, search and live updates while someone else is working on the same Board.
- Password reset, email verification and any sending of email.
- Pending invitations.
- Ownership transfer.
- Default Lists on a new Board.
- Any special meaning for a List's name, such as treating "Done" as finished.

## Further Notes

These details were filled in while writing the spec and were not discussed one by one. Change them if they are wrong:

- The status codes for invalid input, wrong login, email already in use, removing the Owner and a non-Member Assignee.
- Lists can be dragged, in addition to "Move left" and "Move right".
- A negative or non-integer position is invalid.
- A User who loses access to an open Board lands on My boards.
- Logging out ends the session on the server.
