# Taskboard

A team keeps its work on shared boards and moves cards along as the work progresses.

## Language

### Work

**Board**:
A shared space of work, made up of **Lists** in an order everyone sees. Only its **Members** can see or change it.
_Avoid_: Project, workspace

**List**:
A named column of **Cards** on a **Board**. Its name carries no special meaning, so a list called "Done" behaves like any other.
_Avoid_: Column, lane, status

**Card**:
One piece of work, held in exactly one **List**.
_Avoid_: Task, ticket, item

**Due date**:
The calendar day by which a **Card** is meant to be finished.
_Avoid_: Deadline

**Overdue**:
A **Card** whose **Due date** is before today for the person looking at it, whichever **List** it is in.
_Avoid_: Late, expired

### People

**User**:
A person who has signed up.
_Avoid_: Account

**Member**:
A **User** who belongs to a **Board**. One member adds another directly, with nothing to accept.
_Avoid_: Collaborator, participant, invitee

**Owner**:
The **Member** who created a **Board**. The owner alone can delete it or remove other members, and cannot leave it.
_Avoid_: Admin, creator

**Assignee**:
The one **Member**, if any, who has a **Card**.
_Avoid_: Owner (of a card)
