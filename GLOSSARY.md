# Taskboard

A team keeps its work on shared boards and moves cards along as the work progresses.

## Language

### Boards and their contents

**Board**:
A shared space for a team's work, made up of **Lists** and visible only to its **Members**.
_Avoid_: Project, workspace

**List**:
A named, ordered column of **Cards** on a **Board**. Its name carries no special meaning, so a list called "Done" is like any other.
_Avoid_: Column, lane, status

**Card**:
One piece of work, sitting at a particular place in one **List**.
_Avoid_: Task, ticket, item

**Overdue**:
A **Card** whose due date is earlier than the viewer's today, whichever **List** it is in.
_Avoid_: Late, expired

### People

**User**:
A person who has signed up.
_Avoid_: Account

**Member**:
A **User** who can see and change a **Board**. The **Owner** is also a member.
_Avoid_: Collaborator, participant

**Owner**:
The **Member** who created a **Board**, and the only one who can invite or remove members or delete it. Ownership never changes hands.
_Avoid_: Admin, creator

**Assignee**:
The one **Member** a **Card** is given to, if any.
_Avoid_: Responsible, holder

**Invite**:
The **Owner** making a signed-up **User** a **Member**, found by email. It takes effect at once, with nothing to accept.
_Avoid_: Invitation
