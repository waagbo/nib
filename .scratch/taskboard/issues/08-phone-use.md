# 08: Phone use

**What to build:** Every screen is usable and tidy on a phone, and dragging doesn't get in the way of scrolling.

**Blocked by:** 03, 06, 07

**Status:** ready-for-agent

- [x] Log in / sign up, My boards, Board and Card work at phone width, including Member and List controls
- [x] Press and hold drags a Card; a normal swipe scrolls the Board and its Lists
- [x] Logging in works from a phone over plain HTTP on a local network
- [ ] The main flows are checked by hand in a real browser at desktop and phone widths, including dragging, touch dragging, the Overdue mark and the unsaved-changes warning

## Comments

2026-12-26: Checked with scripted headless Chrome (phone emulation at 320 and 390 px, desktop at 1280 px), not by hand or on a real phone, so the last box stays open. Plain HTTP was checked through an insecure hostname mapped to loopback, not over a real network.

Still to try on a real phone:
- Log in using the computer's LAN address.
- Press and hold, swipe, and drag a Card to another List.
- Swipe sideways, then up, starting on a Card. In headless Chrome the second swipe was sometimes ignored, on a bare test page too.
- Open a Card and see whether the keyboard pops up straight away (the title field takes focus).
