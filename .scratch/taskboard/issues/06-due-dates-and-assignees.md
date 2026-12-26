# 06: Due dates and Assignees

**What to build:** A Card can have a due date and one Assignee. The Board shows both and clearly marks Overdue Cards.

**Blocked by:** 03, 05

**Status:** ready-for-agent

- [ ] Adding and editing a Card accept `dueDate` and `assigneeId`, and both can be cleared
- [ ] A due date is a calendar date that comes back unchanged whatever the server, database or browser timezone
- [ ] The Assignee can only be a Member of the Board (400 otherwise)
- [ ] A Card is Overdue from the day after its due date by the viewer's local date, in every List; a Card due today is not
- [ ] Leaving or being removed unassigns that User's Cards on that Board in the same transaction; inviting again doesn't restore them
- [ ] API tests cover the above
