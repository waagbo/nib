# 03: Invite, remove and leave

Spec: `../spec.md`

**What to build:** Members see who is on a Board and who the Owner is. The Owner Invites a User by email and removes Members; any other Member can leave. Covers stories 17-22.

**Blocked by:** 02

**Status:** ready-for-agent

- [x] The member routes work, with the spec's answers for unknown email (404), already a Member (409), removing a non-Member (404) and the Owner removing themselves (400)
- [x] Only the Owner can Invite or remove others (403), and a Member can remove themselves
- [x] A removed or departed Member no longer sees the Board
- [x] API tests cover these, plus the Member and Owner permissions on the board routes from ticket 02
- [x] The screens work on a phone-sized display, look tidy, and say so when a change could not be saved (stories 44-46), checked by hand in a browser

## Comments

2026-12-26: Implemented and reviewed. The screens were checked in headless Chrome with phone emulation (360 px wide) and at desktop width, driven by a script, not on a real phone. Unassigning Cards on removal or leaving (story 23) is left to ticket 06: it needs a transaction, and must guard against a Card being assigned to that User at the same moment.
