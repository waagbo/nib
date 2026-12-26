# 04: Add, rename, reorder and delete Lists

Spec: `../spec.md`

**What to build:** A Member adds Lists to a Board, renames them, moves them with "Move left" and "Move right", and deletes them. The order is stored, through the one ordering module that Cards will also use. Covers stories 24, 25, 27, 28 and 43.

**Blocked by:** 02

**Status:** ready-for-agent

- [x] The list routes work; positions count from 0 without gaps after adding, moving and deleting, including simultaneous requests
- [x] A position past the end means last; a negative or non-integer position is 400; outsiders get 404
- [x] Deleting asks for confirmation
- [x] Acting on something that no longer exists shows a message and reloads the Board
- [x] API tests cover these
- [x] The screens work on a phone-sized display, look tidy, and say so when a change could not be saved (stories 44-46), checked by hand in a browser

## Comments

2026-12-26: Implemented and reviewed. The screens were checked in headless Chrome with phone emulation (360 px wide) and at desktop width, driven by a script, not on a real phone. Cards do not exist yet, so ticket 05 must make deleting a List delete its Cards (and `GET /api/boards/:id` return them in place of the empty array). Dragging a List's header (story 26) is left to ticket 08.
