# 05: Cards

**What to build:** A Member adds a Card to a List, opens it on top of the Board, edits title, description and due date, saves, and deletes it. The Board shows each Card's title and due date, marking Overdue ones (spec stories 27–31, 33–35 and 43–45). Assignee is ticket 06.

**Blocked by:** 04.

**Status:** done

- [x] Card create, edit and delete requests behave as in the spec's API, and a Board includes each List's Cards in order
- [x] A new Card is placed last; positions stay contiguous after adds and deletes, including concurrent ones
- [x] A due date comes back exactly as sent, can be cleared, and an impossible date answers 400
- [x] A User who is not a Member gets 404 for a Card
- [x] Deleting a List or Board removes its Cards
- [x] The open Card has a Save button that sends only changed fields, and asks before discarding unsaved changes
- [x] A Card is Overdue from the day after its due date by the viewer's local date
- [x] Deleting asks for confirmation
- [x] API tests and a browser test cover editing and saving a Card and the Overdue mark
- [x] Usable on a phone
