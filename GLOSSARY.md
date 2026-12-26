# Taskboard

A team keeps its work on shared boards and moves it along as the work progresses.

## Language

### People

**User**:
A person who has signed up.
_Avoid_: Account

**Member**:
A user who belongs to a board and can see and change it.
_Avoid_: Collaborator, participant

**Owner**:
The member who created a board. Only the owner can rename or delete it, or add and remove other members.
_Avoid_: Admin, creator

**Assignee**:
The one member a card is given to. A card may have none.
_Avoid_: Assigned user

### Work

**Board**:
A shared space that holds lists, open only to its members.
_Avoid_: Project

**List**:
A named, ordered group of cards on a board, such as "To do" or "Done".
_Avoid_: Column

**Card**:
One piece of work, which sits in exactly one list.
_Avoid_: Task, ticket

**Overdue**:
A card whose due date has passed.
_Avoid_: Late, expired
