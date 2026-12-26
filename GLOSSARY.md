# Taskboard

A team keeps its work on shared boards and moves it along as it progresses.

## Language

### People

**User**:
A person who has signed up, known to others by name and email.
_Avoid_: Account

**Member**:
A user who belongs to a board, and so can see and change it. The owner is also a member.
_Avoid_: Collaborator, participant

**Owner**:
The member who created a board. Only the owner can rename or delete it, and invite or remove members.
_Avoid_: Admin, creator

**Invite**:
To make an existing user a member of a board. It takes effect at once, with nothing for that user to accept.
_Avoid_: Share

**Assignee**:
The one member a card is given to, if any.
_Avoid_: Owner (of a card)

### Work

**Board**:
A shared space holding a team's work as lists side by side.
_Avoid_: Project, workspace

**List**:
A named, ordered column of cards on one board. Its name carries no meaning to the app.
_Avoid_: Column, status, stage

**Card**:
One piece of work, sitting in one list.
_Avoid_: Task, ticket, issue

**Overdue**:
A card whose due date is before today on the viewer's calendar, whichever list it is in.
_Avoid_: Late, expired
