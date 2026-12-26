# Taskboard

A team keeps its work on shared boards and moves it along as the work progresses.

## Language

### People

**User**:
A person who has signed up.
_Avoid_: Account

**Member**:
A **User** who can see and change a particular **Board**.
_Avoid_: Collaborator, participant

**Owner**:
The **Member** who created a **Board**. Only the Owner can delete it or remove other Members, and the Owner cannot leave it.
_Avoid_: Admin, creator

**Assignee**:
The one **Member** a **Card** is given to. A Card may have none.

### Work

**Board**:
A shared space holding **Lists** side by side.
_Avoid_: Project

**List**:
An ordered group of **Cards** on a **Board**, such as "To do" or "Doing". A List's name carries no meaning to the app.
_Avoid_: Column, status

**Card**:
One piece of work, placed in a **List**.
_Avoid_: Task, ticket, item

**Overdue**:
A **Card** whose due date is earlier than today for the person looking at it.
_Avoid_: Late, expired
