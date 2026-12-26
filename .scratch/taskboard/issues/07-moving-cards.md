# 07: Moving Cards

**What to build:** Members can drag Cards within a List and between Lists, or use a "Move to" control on the open Card. The order is the same for everyone.

**Blocked by:** 05

**Status:** ready-for-agent

- [x] `POST /api/cards/:id/move` behaves as in the spec
- [x] Cards can be dragged to any place, including into an empty List, and the order survives a reload
- [x] The open Card has a "Move to" control for List and position
- [x] Positions stay contiguous in both Lists, including under simultaneous moves; the last move wins
- [x] A position past the end means last; a negative position or a List on another Board gets 400
- [x] A move of or into something that no longer exists shows an error and the Board reloads
- [x] API tests cover the above
