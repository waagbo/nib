# 04: Lists

**What to build:** Members can add, rename, reorder and delete Lists, shown side by side on the Board.

**Blocked by:** 02

**Status:** ready-for-agent

- [x] `POST /api/boards/:id/lists`, `PATCH` and `DELETE /api/lists/:id` behave as in the spec
- [x] Lists are reordered with "Move left" and "Move right" buttons
- [x] Positions count from 0 and stay contiguous after adds, moves, deletes and simultaneous changes; a position past the end means last and a negative one gets 400
- [x] Deleting asks for confirmation
- [x] Blank or over-long names get 400; non-Members get 404
- [x] The Board reloads after every change and when the tab regains focus
- [x] Acting on a List that no longer exists shows an error
- [x] API tests cover the above
