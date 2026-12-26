# 07: Moving Cards

**What to build:** Members drag Cards within and between Lists, or move an open Card with a "Move to list / position" control. Everyone sees the same order.

**Blocked by:** 05

**Status:** resolved

- [ ] A Card can be dragged within its List and to another List, including an empty one
- [ ] On touch, dragging starts with press-and-hold and an ordinary swipe still scrolls
- [ ] The open Card can be moved to a chosen List and position without dragging
- [ ] `POST /api/cards/:id/move` keeps positions without gaps in both Lists, also under concurrent moves
- [ ] A position past the end puts the Card last; negative or non-integer is 400; a List on another Board is refused
- [ ] The order survives a reload
- [ ] A failed move is reported and the true order shown
- [ ] Browser tests cover dragging with a mouse and on a phone-sized touch screen
- [ ] What this adds is tidy, usable on a phone, and covered by tests
