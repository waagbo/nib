# Taskboard

A team keeps its work on shared boards and moves it along as the work progresses.

## Language

### People

**User**:
A person who has signed up.
_Avoid_: Account

**Member**:
A **User** who has access to a **Board**.
_Avoid_: Collaborator, participant

**Owner**:
The **Member** who created the **Board**. A board has exactly one, for as long as it exists.
_Avoid_: Admin, creator

**Assignee**:
The one **Member** a **Card** is given to. A card may have none.
_Avoid_: Assigned user

**Invite**:
To make a **User** a **Member** of a **Board**. It takes effect at once; there is no pending state.

### Work

**Board**:
A shared space of **Lists**, visible only to its **Members**.
_Avoid_: Project

**List**:
An ordered column of **Cards** on a **Board**. Its name carries no meaning to the app.
_Avoid_: Column, stage, status

**Card**:
One piece of work in a **List**.
_Avoid_: Task, ticket

**Overdue**:
A **Card** whose due date is before today, whichever **List** it is in.
_Avoid_: Late, expired
