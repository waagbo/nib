# Taskboard

A team keeps its work on shared boards and moves it along as it progresses.

## Language

**Board**:
A shared space of lists and cards that only its members can see or change.
_Avoid_: Project, workspace

**List**:
A named column on a board that holds cards in a shared order. Its name carries no meaning to the app, so no list counts as "finished".
_Avoid_: Column, status, stage

**Card**:
One piece of work, sitting in exactly one list.
_Avoid_: Task, ticket, item

**Member**:
A user who can see and change a board, the owner included.
_Avoid_: Collaborator, participant

**Owner**:
The member who created the board and alone may rename it, delete it, and invite or remove members.
_Avoid_: Admin, creator

**Invite**:
The owner adding an existing user to a board by their email, effective at once with nothing to accept.
_Avoid_: Invitation request, share

**Assignee**:
The one member a card is given to, if any.
_Avoid_: Responsible, "who has it"

**Overdue**:
A card whose due date is before today where the viewer is, whichever list it is in.
_Avoid_: Late, expired
