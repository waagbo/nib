# 04: Lists

**What to build:** A Member adds, renames, reorders and deletes Lists on a Board, shown side by side (spec stories 23–26, 39 and 44–45). Reordering uses **Move left** and **Move right** controls; Lists are not dragged.

**Blocked by:** 02.

**Status:** ready-for-agent

- [ ] List requests behave as in the spec's API, and a Board includes its Lists in order
- [ ] A new List is placed last; positions stay contiguous from 0 after adds, moves and deletes, including concurrent ones
- [ ] A position past the end goes to the end; a negative or non-whole position answers 400
- [ ] A User who is not a Member gets 404 for a List
- [ ] Deleting asks for confirmation
- [ ] A failed change, or acting on something already deleted, shows a message and reloads the Board
- [ ] API tests and a browser test cover adding a List and the order surviving a reload
- [ ] Usable on a phone
