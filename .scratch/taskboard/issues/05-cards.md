# 05: Add, edit and delete Cards

Spec: `../spec.md`

**What to build:** A Member adds a Card to a List, opens it on top of the Board, edits its title, description and due date with Save or Cancel, and deletes it. The Board shows each Card's title and due date, with Overdue Cards clearly marked. Covers stories 29-32 (Assignee comes in ticket 06), 34-36 and 42.

**Blocked by:** 04

**Status:** ready-for-agent

- [ ] The card create, update and delete routes work (`assigneeId` comes in ticket 06); new Cards are placed last and positions stay without gaps
- [ ] A due date is a calendar date that can be cleared
- [ ] A save sends only the changed fields
- [ ] A Card is marked Overdue from the day after its due date, by the viewer's local calendar, in every List
- [ ] Deleting a Card asks for confirmation; deleting a List or Board deletes its Cards
- [ ] Outsiders get 404; API tests cover these
- [ ] The screens work on a phone-sized display, look tidy, and say so when a change could not be saved (stories 44-46), checked by hand in a browser
