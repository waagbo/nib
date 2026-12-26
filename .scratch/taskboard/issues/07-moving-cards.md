# 07: Moving Cards

**What to build:** A Member drags a Card within its List or to another, or uses **Move to list** on the open Card. The order is the same for everyone and survives a reload (spec stories 36–42 and 44–45).

**Blocked by:** 05.

**Status:** ready-for-agent

- [ ] The move request behaves as in the spec's API; positions stay contiguous in both Lists, including with concurrent moves and adds
- [ ] A position past the end goes to the end; a negative or non-whole position, or a List on another Board, answers 400
- [ ] A Card can be dragged within a List and to another List, including an empty one
- [ ] A dropped Card stays in place while saving; a failed move shows a message and reloads the Board
- [ ] On a phone, press and hold drags and an ordinary swipe still scrolls
- [ ] "Move to list" works without dragging, including by keyboard
- [ ] "Move to list" does not silently discard unsaved edits on the open Card
- [ ] API tests cover ordering, and browser tests drag a Card and reload at desktop and phone size
