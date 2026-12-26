# Taskboard

A team keeps its work on shared boards and moves it along as the work progresses.

## Language

**User**:
A person who has signed up.
_Avoid_: Account

**Board**:
A shared space for work, made of lists side by side, that only its members can see or change.
_Avoid_: Project

**List**:
A named, ordered group of cards on a board, such as "Doing".
_Avoid_: Column, status

**Card**:
One piece of work, placed in a list.
_Avoid_: Task, ticket

**Member**:
A user who has access to a board, including its owner. A member other than the owner can leave it.
_Avoid_: Collaborator, participant

**Owner**:
The member who created the board, and the only one who can rename or delete it, invite users and remove other members.
_Avoid_: Admin

**Invite**:
To make a user a member of a board, effective immediately.

**Assignee**:
The one member a card is given to. A card may have none.

**Overdue**:
A card whose due date is before today, whichever list it is in.
