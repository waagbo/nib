# 02: Create, open, rename and delete Boards

Spec: `../spec.md`

**What to build:** A User sees the Boards they are a Member of on the front page, creates one and becomes its Owner, opens it (it has no Lists yet), renames it, and as Owner deletes it. Outsiders cannot tell it exists. Board access is decided in one place that later slices reuse. Covers stories 10-16.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] The board routes in the design's table work, and `GET /api/boards/:id` returns `members` and `lists`
- [x] An outsider gets 404; a Member who is not the Owner gets 403 on delete
- [x] Deleting asks for confirmation
- [x] API tests cover the routes and permissions (a second Member can be tested once ticket 03 adds Invite)
- [x] The screens work on a phone-sized display, look tidy, and say so when a change could not be saved (stories 44-46), checked by hand in a browser

## Comments

2026-12-26: Implemented and reviewed. The 403 on delete for a Member who is not the Owner has no API test yet: ticket 03 should add it, with a non-Owner Member renaming. Both were checked by hand, with a second Member inserted straight into a temporary database. The screens were checked in headless Chrome with phone emulation (iPhone SE size), and the front page also at desktop width, driven by a script, not on a real phone.
