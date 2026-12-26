# 04: Lists

**What to build:** A Member adds, renames, reorders and deletes Lists on a Board, shown side by side (spec stories 23–26, 39 and 44–45). Reordering uses **Move left** and **Move right** controls; Lists are not dragged.

**Blocked by:** 02.

**Status:** done

- [x] List requests behave as in the spec's API, and a Board includes its Lists in order
- [x] A new List is placed last; positions stay contiguous from 0 after adds, moves and deletes, including concurrent ones
- [x] A position past the end goes to the end; a negative or non-whole position answers 400
- [x] A User who is not a Member gets 404 for a List
- [x] Deleting asks for confirmation
- [x] A failed change, or acting on something already deleted, shows a message and reloads the Board
- [x] API tests and a browser test cover adding a List and the order surviving a reload
- [x] Usable on a phone
