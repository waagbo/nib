# 07: Move Cards from the open Card

Spec: `../spec.md`

**What to build:** A Member chooses a List and position on the open Card to move it, without dragging. The order is the same for everyone and survives a reload. Covers stories 39 and 41.

**Blocked by:** 05

**Status:** ready-for-agent

- [ ] `POST /api/cards/:id/move` works within and between Lists, including into an empty one
- [ ] Positions stay without gaps, including under simultaneous moves
- [ ] A position past the end means last; a List on another Board is 400, or 404 if the requester cannot see that Board
- [ ] The control works with a keyboard
- [ ] API tests cover these and that the order survives a server restart
- [ ] The screens work on a phone-sized display, look tidy, and say so when a change could not be saved (stories 44-46), checked by hand in a browser
